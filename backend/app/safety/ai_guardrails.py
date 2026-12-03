import re


CARE_REQUEST = re.compile(
    r"\b(?:diagnos\w*|should i (?:take|stop|start|skip)|can i (?:take|stop|start|skip)|"
    r"do i have|might i have|does this mean i have|am i diabetic|"
    r"(?:increase|decrease|change|adjust|double|reduce) (?:my |the )?dose|"
    r"what (?:medicine|dose) should|which medicine should|recommend (?:a |an )?(?:dose|medicine))\b"
    r"|রোগ নির্ণ[য়য়]|কি আমার .* হয়েছে|আমার কি .* হয়েছে|ওষুধ .*খাব কি|ওষুধ .*বন্ধ করব|ডোজ.*(?:বাড়াব|কমাব|বদলাব|পরিবর্তন)",
    re.IGNORECASE,
)
