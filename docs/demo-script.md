# SOMOY PHP web demo

## Run locally

Start FastAPI and MongoDB using the README. From the repository root, run `php -S 127.0.0.1:8080 -t frontend api/site.php`, then open `http://127.0.0.1:8080`. On Windows with XAMPP, use `C:\xampp\php\php.exe` if PHP is missing from PATH.

## Demo flow

1. Open the PHP sign-in page, register a demo account, and sign in.
2. Open the PHP dashboard and create a fictional family member profile.
3. Upload a synthetic report from the PHP upload screen. When OCR is available, compare the extracted fields with the original, correct them, and explicitly confirm the record.
4. As later features become available, show a confirmed prescription driving the medicine schedule, confirmed results appearing on the timeline, and an assistant answer based on confirmed records.

For the hosted demo, use the Vercel PHP preview and verify that sign-in and authenticated requests reach the same-origin FastAPI endpoints on Vercel before demonstrating document workflows.
