# LinkedIn post (draft)

Edit freely, add 2–3 screenshots or a short screen recording, and when you
type "@Microsoft Club GIKI" pick the official page from the dropdown so the tag links.

---

🎾 Just shipped my Code2Launch project: a Padel Court Booking System for GIKI!

Booking the padel court used to mean asking around and hoping nobody else had the same slot. So I built a web app where players can:

✅ See every free slot for the next 14 days
✅ Book a 60 or 90-minute game in two taps
✅ Manage and cancel their bookings
🤖 Just ask: "Friday after 8pm, 4 of us", and the AI finds slots that are actually free

What I learned building it:
🔐 Row Level Security in Supabase: every table locked down with a policy for each operation, so players can only ever see and change their own data
🧱 Letting the database enforce the rules: a Postgres exclusion constraint makes double booking impossible, even if two people click at the same time
🧠 Using Gemini the safe way: it understands the request (even Roman Urdu like "kal shaam"), but the database decides what's free, so it can't make up a slot. The API key stays in Supabase secrets inside an Edge Function, never in the frontend
🚀 Shipping it: React + Vite frontend, a clean API layer, deployed on Vercel

Try it here 👉 [your live link]
Code 👉 [your GitHub link]

Thanks to @Microsoft Club GIKI for the Code2Launch challenge!

#Code2Launch #Supabase #Gemini #React #WebDevelopment #GIKI #BuildInPublic
