# SanctuaryHub: Project Notes

A running list of what was checked, what was built, and what still needs a decision.
Newest entries at the top.

---

## 29 November 2026

### 1. Events page redesign: built, not yet live

The member Events screen in the dashboard was rebuilt to match the approved design:
https://claude.ai/artifact/FvCMHJHJZ4WAf2U4GfEQZa (open `#tickets` for the My Tickets view).

**Status:** the code is written but **not committed and not deployed**.

**What changed**

| File | Change |
|---|---|
| [web/src/components/events/MemberEvents.jsx](web/src/components/events/MemberEvents.jsx) | New. The Events header, Browse Events and My Tickets. |
| [web/src/components/events/memberEvents.css](web/src/components/events/memberEvents.css) | New. Styles for light and dark mode. |
| [web/src/app/dashboard/page.js](web/src/app/dashboard/page.js) | The old poster grid and "My Registrations" cards were replaced with the new components. The event details window now says "View my ticket". |

**Tabs renamed:** "All Events" is now **Browse Events**, and "My Registrations" is now **My Tickets**.

**Browse Events**
- One search bar, with **Province** and **Price** dropdowns. Press `/` to jump to search.
- A **"Next up"** card with a live countdown.
- An **agenda** with large dates, next to a **calendar**. On phones, the calendar becomes a strip of dates you swipe.
- A **"Your next ticket"** card showing its QR code.
- Past events are folded away at the bottom.

**My Tickets**
- Each registration looks like a ticket, with the **QR code already showing**. Tap the code to enlarge it.
- **Group bookings** list everyone on the booking. A menu switches whose QR code is showing.
- Past tickets show a **Checked in** or **Not attended** stamp.

**All the old actions still work:** Register, Register a group, Details, Directions, Pay now, Request cancellation, Withdraw, Ask again, and a QR code for each person in a group.

**Where it differs from the design, because it uses real data**
- **Times show exactly as stored.** An event saved at midnight shows "12:00 AM".
- **No ticket numbers.** The system doesn't have them, so the ticket shows the holder's name under the QR code.
- **Events without a photo** show the church logo and "Photo coming soon".
- **Admins are unchanged.** They keep their own event management screens.

**How it was checked:** lint passes. The new components were rendered with sample data and screenshotted at desktop and phone width, in light and dark mode. They have **not** been tested inside the running app yet.

**Before it goes live**
- [ ] `localhost:8713` runs a production build (`next start`), so it won't show the change until the app is rebuilt and restarted.
- [ ] `page.js` also contains other unfinished work (the Joy AI changes). Committing `page.js` will include both, so decide whether they ship together.
- [ ] Check it in the real app, then commit and push so Vercel deploys it.

---

### 2. Capstone paper check: Table 29 "List of Modules"

**Paper checked:** `E:\SanctuaryHub-Capstone.docx` (newest version, 26 Nov 2026), Table 29, page 98.

**Result:** all **31 functions** in Table 29 are built in the system: the web dashboard plus the ministry app. **4 things don't match** what the table says. For each one, either update the paper or change the system.

#### Mismatches (needs a decision)

| # | Table 29 says | The system actually does | Choose one |
|---|---|---|---|
| 1 | **B1–B2:** Guests can use the Community Hub and create, like and comment on posts | Guests are **blocked on purpose**. The Hub shows as locked until they become a member. Members can post, like and comment. See [permissions.js:579](web/src/lib/permissions.js#L579) and [permissions.js:847](web/src/lib/permissions.js#L847). | [ ] Fix paper: remove the Guest marks for B1–B2 &nbsp; [ ] Fix system: open the Hub to Guests |
| 2 | **B4:** All 6 roles use the Spiritual AI Assistant | The **"Spiritual Assistant" page is Admin and Super Admin only** ([permissions.js:623](web/src/lib/permissions.js#L623)). Everyone can talk to **Joy**, the AI chatbot, on the homepage and on every dashboard page, Guests included. | [ ] Fix paper: say Joy is the AI assistant for all roles &nbsp; [ ] Fix system: open the page to everyone |
| 3 | Roles are **Member** and **Song Leader** | The system's roles are **Guest, Church Member, Ministry Member, Pastor, Admin, Super Admin**. "Song Leader" is a *position* inside Ministry Member ([permissions.js:37](web/src/lib/permissions.js#L37)), like Schedule Plotter, Media Head and Head Usher. | [ ] Fix paper: use the new role names, or explain the change |
| 4 | **C1:** Members can view ministry meetings | Only **Ministry Members**, Pastors and Admins see Ministry Meetings ([permissions.js:585](web/src/lib/permissions.js#L585)). A Church Member who isn't in a ministry sees Events only. | [ ] Fix paper: say "Ministry Member" &nbsp; [ ] Fix system: show meetings to all members |

**Wording only (no decision needed):** F2 "Manage live streams" is built, but its sidebar label is **"Social Media"**.

#### What matches

| Group | Where it is in the system |
|---|---|
| **A. Public website & account** | Homepage, "News & Upcoming Events", Sign up, Log in (including Google), Forgot password, Change password, My Profile (Preferences, Sign-in & security tab), Log out |
| **B3. Bible Reader** | Dashboard > Bible Reader, open to every role, Guests too |
| **C. Member functions** | Weekly Schedule, Chat, and in the ministry app: File an Excuse, Ask for a Substitute, Swap Schedule. Also Recordings and lyrics. Writing lyrics is for the Media team only, which matches C6. |
| **D. Song Leader functions** | Weekly Schedule and notifications, Assign Lineup, the lineup editor (with practice date and time), Attendance (Present / Late / Excused / Absent), substitute and excuse history, Chat |
| **E. Pastor functions** | Ministry Meetings, Events (create), Announcements (create), Reports, and the attendance chart on the Pastor dashboard |
| **F. Admin functions** | Ministry Management, live streams ("Social Media"), Assign Lineup, PAW Logs (excuses and substitutes), User Management, Recordings |
| **G. Super Admin functions** | Permissions Control (behind its own access password), Roles & Permissions, System Config, Audit Logs |

#### Other things to fix in the paper

- [ ] **The total row doesn't add up.** Table 29 lists **31 functions**, but its total says **28** (2 + 4 + 4 + 4 + 7 + 7). That row seems to count the 7 groups per role, not the functions, and a panel may ask about it.
- [ ] **The system has features the table doesn't list.** Consider adding them, or describing them as extra features beyond the original plan:
  - Giving and donations, and Mode of Payment
  - Joyful Cares (the Pastors' care desk)
  - Live, and Sermons
  - Event registration with QR codes, RFID check-in and Accommodation
  - ISOM Management and ISOM Inquiries
  - First-time Visitors ("Plan Your First Visit")
  - News
  - Joy AI management
  - Terms & Conditions

---

### 3. Bible Reader redesign: built, needs one SQL step

Rebuilt to match the approved design: https://claude.ai/artifact/NHMSHFYnVMstZwf7ay3N7G

**Status:** the code is written but **not committed and not deployed**.

**Required step:** run [web/supabase/migrations/bible_reader.sql](web/supabase/migrations/bible_reader.sql) in the Supabase SQL editor. Until then the reader still works, but highlights, notes, bookmarks and reading progress can't be saved, and members see a short notice when they try.

**Decisions made**

| Question | Choice |
|---|---|
| Where the Bible text comes from | **KJV, BSB, WEB and Tagalog** come word-for-word from a free public-domain source (bible-api.com). **NIV, NKJV, AMP, CEV and Cebuano** are still written out by the AI, with a warning that the wording may not be exact. |
| Reading plan | **Personal progress:** "Mark as read", a daily streak, chapters read per book, and "continue where you left off". |
| Highlights, notes, bookmarks | **Saved to the member's account,** so they follow them from device to device. |

**What changed**

| File | What it is |
|---|---|
| [web/src/components/bible/BibleReader.jsx](web/src/components/bible/BibleReader.jsx) + [bibleReader.css](web/src/components/bible/bibleReader.css) | The new reader and Joy's study panel. |
| [web/src/lib/bible.js](web/src/lib/bible.js) | Books, versions and reference parsing ("John 3:16", "1 cor 13"). |
| [web/src/lib/bibleServer.js](web/src/lib/bibleServer.js) | Fetches exact text, and AI text for the other versions. |
| [web/src/app/api/bible/chapter](web/src/app/api/bible/chapter/route.js) | The text of one chapter. |
| [web/src/app/api/bible/me](web/src/app/api/bible/me/route.js) | A member's highlights, notes, bookmarks and progress. |
| [web/src/app/api/bible/study](web/src/app/api/bible/study/route.js) | Joy: Explain, verse help, Ask, Reflect, and verses by topic. |
| [web/src/app/dashboard/page.js](web/src/app/dashboard/page.js) | The old Bible Reader was removed (260 lines) and the new one mounted. |

**How Joy is kept honest**
- Joy always reads the **exact** text: your chosen version when it's an exact one, otherwise the BSB.
- Any verse she points to elsewhere is fetched exactly, never written by her.
- Her answers are kept for a week per chapter, level and language, which saves AI quota.

**How it was checked:** lint passes, the text source was tested for every edition, and the component was rendered with sample data at desktop and phone width. It has **not** been tested inside the running app with a real account.

**Worth knowing**
- **The free text source has rate limits.** Chapters are cached for a month, but a very busy day could hit them. The long-term fix is to store the public-domain texts ourselves.
- **Joy uses the existing Groq key.** If it's missing, the reader still shows the text, but Joy is off.
