"""Exercise the NVIDIA Build API with fictional test data only."""

import json
import os
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions"
MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"


def demo_payload():
    return {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": (
                "You are testing the SOMOY record assistant with fictional data. "
                "Answer in plain Bangla. Use only the supplied confirmed record. "
                "Preserve the number and unit, cite the record ID, and offer one "
                "question to ask a doctor. Do not diagnose or recommend medicines or dose changes."
            )},
            {"role": "user", "content": json.dumps({
                "question": "রিপোর্টে হিমোগ্লোবিনের ফল কী এবং চিকিৎসকের কাছে কী জানতে পারি?",
                "record": {"id": "FICTIONAL-LAB-01", "status": "confirmed", "test": "Hemoglobin",
                           "result": "11.2", "unit": "g/dL", "printed_range": "12.0–15.0"},
            }, ensure_ascii=False)},
        ],
        "max_tokens": 700,
        "temperature": 0.1,
        "chat_template_kwargs": {"enable_thinking": False},
    }


def main():
    key = os.environ.get("NVIDIA_API_KEY")
    if not key:
        sys.exit("Set NVIDIA_API_KEY in your local shell before running the NVIDIA trial.")
    request = Request(ENDPOINT, data=json.dumps(demo_payload()).encode("utf-8"), headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json",
    })
    try:
        with urlopen(request, timeout=45) as response:
            answer = json.load(response)["choices"][0]["message"]["content"]
    except HTTPError as error:
        sys.exit(f"NVIDIA returned HTTP {error.code}.")
    except (URLError, TimeoutError):
        sys.exit("The NVIDIA endpoint could not be reached.")
    except (ValueError, KeyError, IndexError, TypeError):
        sys.exit("NVIDIA returned an unexpected response.")
    if not isinstance(answer, str) or not answer.strip():
        sys.exit("NVIDIA returned an empty answer.")
    print(answer)


if __name__ == "__main__":
    main()
