import unicodedata

from ..safety.range_checker import printed_range_status


MEDLINE = "https://medlineplus.gov/lab-tests/"
CBC = MEDLINE + "complete-blood-count-cbc/"
LIPIDS = MEDLINE + "cholesterol-levels/"
TERMS = (
    (("hemoglobin", "haemoglobin", "hgb", "hb", "হিমোগ্লোবিন"),
     "রক্তে হিমোগ্লোবিনের পরিমাণ মাপে। হিমোগ্লোবিন শরীরে অক্সিজেন পৌঁছে দেয়।",
     "Measures the amount of hemoglobin, the protein that carries oxygen in red blood cells.", CBC),
    (("white blood cell count", "white blood cells", "wbc", "wbc count", "total wbc count", "total leucocyte count", "tlc"),
     "রক্তে শ্বেত রক্তকণিকার সংখ্যা মাপে। এই কোষগুলো সংক্রমণের বিরুদ্ধে লড়তে সাহায্য করে।",
     "Counts white blood cells, which help fight infection.", CBC),
    (("red blood cell count", "red blood cells", "rbc", "rbc count", "total rbc count"),
     "রক্তে লাল রক্তকণিকার সংখ্যা মাপে। এই কোষগুলো অক্সিজেন বহন করে।",
     "Counts red blood cells, which carry oxygen.", CBC),
    (("platelets", "platelet count", "plt", "প্লেটলেট"),
     "রক্তে প্লেটলেটের সংখ্যা মাপে। প্লেটলেট রক্ত জমাট বাঁধতে সাহায্য করে।",
     "Counts platelets, which help blood clot.", CBC),
    (("hematocrit", "haematocrit", "hct", "pcv", "packed cell volume"),
     "রক্তের কতটা অংশ লাল রক্তকণিকা দিয়ে তৈরি, তা মাপে।",
     "Measures the share of your blood made up of red blood cells.", CBC),
    (("mcv", "mean corpuscular volume"),
     "লাল রক্তকণিকার গড় আকার মাপে।",
     "Measures the average size of red blood cells.", CBC),
    (("glucose", "blood glucose", "fasting blood glucose", "fasting blood sugar", "fbs", "fpg",
      "random blood glucose", "random blood sugar", "rbs", "গ্লুকোজ", "রক্তে গ্লুকোজ"),
     "রক্তে গ্লুকোজ নামে এক ধরনের চিনির পরিমাণ মাপে।",
     "Measures glucose, a type of sugar in the blood.", MEDLINE + "blood-glucose-test/"),
    (("hba1c", "a1c", "hemoglobin a1c", "haemoglobin a1c"),
     "গত দুই থেকে তিন মাসে রক্তে চিনির গড় মাত্রা কেমন ছিল, তার ধারণা দেয়।",
     "Shows your average blood sugar over roughly the past two to three months.",
     MEDLINE + "hemoglobin-a1c-hba1c-test/"),
    (("creatinine", "serum creatinine", "blood creatinine", "ক্রিয়েটিনিন"),
     "রক্তে ক্রিয়েটিনিন নামের বর্জ্য পদার্থের পরিমাণ মাপে। কিডনি রক্ত থেকে এটি সরায়।",
     "Measures creatinine, a waste product the kidneys remove from the blood.", MEDLINE + "creatinine-test/"),
    (("alt", "sgpt", "alt (sgpt)", "alanine aminotransferase"),
     "রক্তে ALT নামে একটি এনজাইমের পরিমাণ মাপে। এটি মূলত লিভারের কোষে থাকে।",
     "Measures ALT, an enzyme found mostly in liver cells.", MEDLINE + "alt-blood-test/"),
    (("cholesterol", "total cholesterol", "serum cholesterol"),
     "রক্তে মোট কোলেস্টেরলের পরিমাণ মাপে। কোলেস্টেরল এক ধরনের মোমের মতো পদার্থ।",
     "Measures the total amount of cholesterol in your blood.", LIPIDS),
    (("ldl", "ldl cholesterol", "ldl-c", "ldl (calculated)"),
     "রক্তে LDL কণার সঙ্গে থাকা কোলেস্টেরলের পরিমাণ জানায়।",
     "Shows the amount of cholesterol carried by LDL particles.", LIPIDS),
    (("hdl", "hdl cholesterol", "hdl-c"),
     "রক্তে HDL কণার সঙ্গে থাকা কোলেস্টেরলের পরিমাণ জানায়।",
     "Shows the amount of cholesterol carried by HDL particles.", LIPIDS),
    (("triglyceride", "triglycerides", "serum triglycerides", "tg"),
     "রক্তে ট্রাইগ্লিসারাইড নামে এক ধরনের চর্বির পরিমাণ মাপে।",
     "Measures triglycerides, a type of fat in the blood.", LIPIDS),
)

COMPARISONS = {
    "above": ("ফলটি রিপোর্টে দেওয়া ঊর্ধ্বসীমার বাইরে।", "This result is outside the report’s upper limit."),
    "below": ("ফলটি রিপোর্টে দেওয়া নিম্নসীমার বাইরে।", "This result is outside the report’s lower limit."),
    "within": ("ফলটি রিপোর্টে দেওয়া সীমার মধ্যে আছে।", "This result is within the limits printed on the report."),
    "missing": ("এই ফলের জন্য রিপোর্টের কোনো সীমা লেখা হয়নি।",
                "No printed range was entered for this result."),
    "unclassified": ("লেখা ফল ও সীমা থেকে নির্ভরযোগ্যভাবে তুলনা করা যায়নি।",
                     "The entered result and range could not be compared reliably."),
}


def comparable_label(label: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", label).casefold().strip(" .:").split())


def analyze_line(line: dict) -> dict:
    label = comparable_label(line["label"])
    description = next((dict(bn=bn, en=en, source=source)
                        for aliases, bn, en, source in TERMS if label in aliases), None)
    status = printed_range_status(line["value"], line.get("detail", ""))
    bn, en = COMPARISONS[status or ("unclassified" if line.get("detail", "").strip() else "missing")]
    return {**line, "range_status": status, "comparison": {"bn": bn, "en": en}, "description": description}
