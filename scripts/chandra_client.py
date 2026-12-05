"""Send a local document image to a Chandra OpenAI-compatible endpoint."""

import argparse
import base64
import os
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_url", help="API base URL, for example https://example.trycloudflare.com/v1")
    parser.add_argument("image", type=Path)
    args = parser.parse_args()

    from chandra.output import parse_markdown
    from chandra.prompts import OCR_LAYOUT_PROMPT
    from openai import OpenAI
    from PIL import Image, ImageOps
    from io import BytesIO

    with Image.open(args.image, formats=("JPEG", "PNG", "WEBP")) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
        image.thumbnail((2048, 2048))
        buffer = BytesIO()
        image.save(buffer, format="PNG")
    image_url = "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")
    base_url = args.base_url.rstrip("/")
    if not base_url.endswith("/v1"):
        base_url += "/v1"
    with OpenAI(base_url=base_url, api_key=os.environ.get("CHANDRA_API_KEY", "EMPTY"),
                timeout=150, max_retries=0) as client:
        result = client.chat.completions.create(
            model="chandra", temperature=0, max_tokens=4096,
            messages=[{"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": image_url}},
                {"type": "text", "text": OCR_LAYOUT_PROMPT},
            ]}],
        )
    choice = result.choices[0]
    if choice.finish_reason != "stop" or not choice.message.content:
        parser.exit(1, "The OCR response was empty or incomplete. Try a smaller crop.\n")
    print(parse_markdown(choice.message.content, include_headers_footers=True, include_images=False))


if __name__ == "__main__":
    main()
