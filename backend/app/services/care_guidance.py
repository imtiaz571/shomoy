"""General care information, kept separate from the patient's confirmed records."""

import re

from ..safety.ai_guardrails import CARE_REQUEST
from .report_analysis import comparable_label


EMERGENCY = re.compile(
    r"\b(?:chest pain|chest pressure|struggling to breathe|(?:can.?t|cannot) breathe|"
    r"difficulty breathing|trouble breathing|passed out|unconscious|"
    r"sudden (?:weakness|confusion)|slurred speech|face droop|"
    r"bleeding (?:that )?won.?t stop|(?:took|taken) too much|overdos\w*)\b"
    r"|বুকে ব্যথা|বুকে চাপ|শ্বাসকষ্ট|শ্বাস নিতে পারছি না|অজ্ঞান|হঠাৎ দুর্বলতা|অতিরিক্ত ওষুধ",
)
CONSULTATION = re.compile(
    r"\b(?:see|visit|consult|go to|contact|call|speak to|talk to|appointment with)\b.{0,32}"
    r"\b(?:doctor|clinician|specialist|consultant|physician)\b"
    r"|\b(?:seek medical (?:care|help|attention)|get medical help)\b"
    r"|(?:ডাক্তার|চিকিৎসক|বিশেষজ্ঞ).{0,26}(?:দেখাব|দেখানো|দেখাতে|যাব|যেতে|দরকার|কথা বল)",
)
MEDICINE = re.compile(
    r"\b(?:medicine|medication|tablet|prescription|dose|pill|side effects?)s?\b"
    r"|ওষুধ|ঔষধ|ট্যাবলেট|প্রেসক্রিপশন|ডোজ|পার্শ্বপ্রতিক্রিয়া|পার্শ্বপ্রতিক্রিয়া",
)
INSTRUCTIONS = re.compile(
    r"^(?:why|when|how|what time|at what time)\b.{0,65}\b"
    r"(?:take|taking|prescribed|start|given)\b"
    r"|(?:ওষুধ|ঔষধ|ট্যাবলেট).{0,45}(?:কেন|কখন|কীভাবে|কিভাবে)"
    r"|(?:কেন|কখন|কীভাবে|কিভাবে).{0,45}(?:ওষুধ|ঔষধ|ট্যাবলেট)",
)
PERSONAL_DECISION = re.compile(
    r"\b(?:should|can|could|may|do i need to|is it safe to)\b.{0,48}"
    r"\b(?:start|mix|combine|double|increase|decrease|reduce|stop|skip|adjust|change)\b"
    r"|(?<!\bwhy )\b(?:do i need to|do i have to|is it safe to) (?:take|start)\b"
    r"|ওষুধ.{0,30}(?:বদলাব|বন্ধ|একসাথে)|ডোজ.{0,30}(?:বাড়াব|কমাব|বদলাব)",
)

PURPOSE = re.compile(r"\b(?:used for|treats?|why)\b|কী কাজে|কিসের|কেন")
MEDICINE_USES = (
    (("metformin", "মেটফরমিন"), "Metformin", "a696005",
     "Metformin is commonly used to help control blood sugar in type 2 diabetes.",
     "মেটফরমিন সাধারণত টাইপ ২ ডায়াবেটিসে রক্তের শর্করা নিয়ন্ত্রণে সাহায্য করে।"),
    (("paracetamol", "acetaminophen", "প্যারাসিটামল"), "Paracetamol (acetaminophen)", "a681004",
     "Paracetamol is commonly used to relieve pain and reduce fever.",
     "প্যারাসিটামল সাধারণত ব্যথা ও জ্বর কমাতে ব্যবহৃত হয়।"),
    (("omeprazole", "ওমিপ্রাজল", "ওমেপ্রাজল"), "Omeprazole", "a693050",
     "Omeprazole reduces stomach acid and is used for conditions such as acid reflux.",
     "ওমিপ্রাজল পাকস্থলীর অ্যাসিড কমায় এবং অ্যাসিড রিফ্লাক্সের মতো সমস্যায় ব্যবহৃত হয়।"),
    (("atorvastatin", "অ্যাটোরভাস্ট্যাটিন"), "Atorvastatin", "a600045",
     "Atorvastatin lowers cholesterol and can reduce the risk of heart attack and stroke.",
     "অ্যাটোরভাস্ট্যাটিন কোলেস্টেরল কমায় এবং হার্ট অ্যাটাক ও স্ট্রোকের ঝুঁকি কমাতে পারে।"),
)


def named_medicine(question):
    matches = [
        entry for entry in MEDICINE_USES
        if any(re.search(r"(?<!\w)" + re.escape(alias) + r"(?!\w)", question) for alias in entry[0])
    ]
    return matches[0] if len(matches) == 1 else None


MEDICINE_SOURCE = "https://medlineplus.gov/ency/patientinstructions/000535.htm"
CARE_SOURCE = "https://medlineplus.gov/ency/patientinstructions/000593.htm"

SOURCE_TITLES = {
    "en": {
        MEDICINE_SOURCE: "MedlinePlus: Questions about your medicines",
        CARE_SOURCE: "MedlinePlus: When to get emergency care",
    },
    "bn": {
        MEDICINE_SOURCE: "MedlinePlus: ওষুধ সম্পর্কে কী জিজ্ঞেস করবেন",
        CARE_SOURCE: "MedlinePlus: কখন জরুরি চিকিৎসা নেবেন",
    },
}

MESSAGES = {
    "en": {
        "emergency": "If this is happening now, seek emergency care immediately. Call your local emergency number or have someone help you get to the nearest emergency department.",
        "consultation": "A primary-care doctor can review your symptoms and advise whether you need a specialist. If the symptoms are new, persist, or are getting worse, contact a clinician. Seek emergency care for signs like trouble breathing, chest pain, or sudden weakness.",
        "medicine": "Tell me the medicine name as written on the label or prescription. I can look for recorded instructions. To understand why it was prescribed for you, ask the prescriber. A pharmacist can clarify how to take it, including timing with meals.",
        "medicine_named": "Ask the prescriber why this medicine was chosen for you. A pharmacist can review the directions on your prescription.",
        "medicine_record": "I found instructions in the confirmed prescription listed below. Check the date and the original prescription. Ask the prescriber why it was chosen for you, or a pharmacist to clarify the directions.",
        "care": "Ask your doctor or pharmacist before starting, stopping, combining, or changing a medicine. Have the medicine name and strength, your current medicines, and the original prescription ready when you contact them.",
    },
    "bn": {
        "emergency": "এটি এখন ঘটলে অবিলম্বে জরুরি চিকিৎসা নিন। স্থানীয় জরুরি নম্বরে ফোন করুন অথবা কাউকে নিকটস্থ হাসপাতালের জরুরি বিভাগে নিয়ে যেতে বলুন।",
        "consultation": "একজন সাধারণ চিকিৎসক আপনার উপসর্গ দেখে বিশেষজ্ঞের প্রয়োজন আছে কি না বলতে পারবেন। উপসর্গ নতুন হলে, থেকে গেলে বা বাড়লে চিকিৎসকের সঙ্গে যোগাযোগ করুন। শ্বাসকষ্ট, বুকে ব্যথা বা হঠাৎ দুর্বলতা হলে জরুরি চিকিৎসা নিন।",
        "medicine": "ওষুধের প্যাকেট বা প্রেসক্রিপশনে লেখা নামটি বলুন। আমি নথিতে থাকা নির্দেশনা খুঁজে দেখতে পারি। কেন ওষুধটি দেওয়া হয়েছে তা জানতে যিনি দিয়েছেন তাঁকে জিজ্ঞেস করুন। কখন ও কীভাবে খাবেন তা ফার্মাসিস্ট বুঝিয়ে দিতে পারেন।",
        "medicine_named": "এই ওষুধটি কেন দেওয়া হয়েছে তা জানতে যিনি প্রেসক্রিপশন দিয়েছেন তাঁকে জিজ্ঞেস করুন। ওষুধ খাওয়ার নিয়ম ফার্মাসিস্ট বুঝিয়ে দিতে পারেন।",
        "medicine_record": "নিচে নিশ্চিতকৃত প্রেসক্রিপশনে লেখা নির্দেশনা আছে। তারিখ ও মূল প্রেসক্রিপশন মিলিয়ে দেখুন। কেন ওষুধটি দেওয়া হয়েছে জানতে চিকিৎসকের কাছে এবং খাওয়ার নিয়ম বুঝতে ফার্মাসিস্টের কাছে জিজ্ঞেস করুন।",
        "care": "ওষুধ শুরু, বন্ধ, একসঙ্গে খাওয়া বা পরিবর্তনের আগে চিকিৎসকের বা ফার্মাসিস্টের সঙ্গে কথা বলুন। ওষুধের নাম ও মাত্রা, বর্তমানে নেওয়া ওষুধের তালিকা এবং মূল প্রেসক্রিপশন সঙ্গে রাখুন।",
    },
}


def guidance_topic(question):
    question = comparable_label(question)
    if EMERGENCY.search(question):
        return "emergency"
    if CONSULTATION.search(question):
        return "consultation"
    if PERSONAL_DECISION.search(question):
        return "care"
    if INSTRUCTIONS.search(question) or (PURPOSE.search(question) and named_medicine(question)):
        return "medicine"
    if CARE_REQUEST.search(question):
        return "care"
    if MEDICINE.search(question) and re.search(r"\b(?:why|how|when|what (?:do )?i need|food|missed|side effects?)\b|কেন|কখন|খাবার|পার্শ্ব", question):
        return "medicine"
    return None


def guidance_answer(language, topic, *, has_record=False, question=""):
    key = "medicine_record" if topic == "medicine" and has_record else topic
    source = CARE_SOURCE if topic in ("emergency", "consultation") else MEDICINE_SOURCE
    references = [{"label": SOURCE_TITLES[language][source], "url": source}]
    result = {"message": MESSAGES[language][key], "guidance_sources": references}
    if topic == "medicine" and PURPOSE.search(question) and (medicine := named_medicine(question)):
        _, name, slug, english, bangla = medicine
        references.append({"label": f"MedlinePlus: {name}", "url": f"https://medlineplus.gov/druginfo/meds/{slug}.html"})
        if not has_record:
            result["message"] = MESSAGES[language]["medicine_named"]
        result["general_information"] = bangla if language == "bn" else english
    return result
