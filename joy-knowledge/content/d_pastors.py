DOC = {
    'file': 'How to use SanctuaryHub · Pastors',
    'title_full': 'How to use SanctuaryHub · Pastors',
    'about': 'Step-by-step help for Pastors: the Pastor overview, Joyful Cares, the Care inbox, sermons, announcements, meetings, ISOM inquiries and reports.',
    'kicker': 'SANCTUARYHUB GUIDE · FOR PASTORS',
    'title': 'How to use SanctuaryHub',
    'subtitle': 'Pastors',
    'intro': [
        'This guide is for the Pastors of Joyful Sound Church International. It explains the pages a Pastor sees in SanctuaryHub: '
        'the Pastor\'s overview, Joyful Cares and the Care inbox, sermons, announcements, ministry meetings, member events, ISOM inquiries and reports.',
        'Everything in the Members guide works for Pastors too. Words in bold are the exact names of pages and buttons on the screen.',
    ],
    'pages': [],
}
P = DOC['pages']

P.append({'toc': 'The Pastor\'s sidebar', 'h': 'What pages does a Pastor have?',
          'also': 'pastor dashboard, pastor sidebar, pastor menu, what can a pastor do',
          'body': [
    ('p', 'A Pastor\'s sidebar has **Home**, **Live** and **Joyful Cares** at the top, then:'),
    ('bullets', [
        '**Preaching & Worship**: Sermons, Weekly Schedule, Praise & Worship, Song Playlist, Ministry Meetings, Recordings (and Assign Lineup if the Pastor also holds a lineup position).',
        '**Church Life**: Announcements, Events, Community Events, User Events (and My Events if an Admin gave event permissions).',
        '**Community**: Community Hub and Chat. **Give**. **ISOM**: ISOM Inquiries. **Resources**: Bible Reader. **Reports**.',
    ]),
    ('p', 'What Pastors do not do in SanctuaryHub: create or edit church **Events**, manage registrations, payments or check-in, confirm gifts, '
          'or manage accounts and roles. Those are for the Admins. Pastors can browse and register for events like any member, and export an event\'s registrations from Home.'),
]})

P.append({'toc': 'Home: Needs your attention', 'h': 'What does the Pastor\'s Home page show?',
          'also': 'pastor overview, home page, needs your attention, dashboard summary, what needs me',
          'body': [
    ('p', 'Home is the **Pastor\'s overview**: a greeting, how many days to the Sunday service, and the buttons **Download reports** and **Post announcement**.'),
    ('p', '**Needs your attention** lists what is waiting. Tap a chip to open its page:'),
    ('bullets', [
        'Members who need a follow-up, and care follow-ups that are overdue (Joyful Cares).',
        '"No lineup for Sunday yet" or lineup parts still open (Assign Lineup).',
        'Event payments to check, ISOM inquiries waiting, and new accounts not verified yet.',
    ]),
    ('p', 'When nothing is pending it says "All caught up. Nothing needs you right now." The page refreshes itself while it is open.'),
]})

P.append({'toc': 'Home: the cards', 'h': 'What do the cards on the Pastor\'s Home mean?',
          'also': 'sunday check-ins chart, attendance chart, sunday readiness, ministries attendance, coming up, people to greet, new accounts, birthdays',
          'body': [
    ('bullets', [
        '**Sunday check-ins**: a chart of the last 12 Sundays, counting ministry app check-ins, RFID cards and attendance marked by hand, with the average.',
        '**Sunday readiness**: the lineup parts that are filled for Sunday, with **Open lineup** or **Plan lineup**.',
        '**Joyful Cares**: how the ministry members are doing, and up to 3 who need a follow-up.',
        '**Ministries**: each team\'s Sunday attendance over the last 8 recorded Sundays, and the change.',
        '**Coming up**: the next events and ministry meetings, with registrations and RSVPs. The export icon (**Export registrations**) downloads an event\'s list as PDF, Excel, Word or CSV.',
        '**Giving**: the open donation drives and how much has been raised, with **Donations report**.',
        '**People to greet**: **New accounts** from the last 14 days and **Birthdays** in the next 7 days, each with a Message button.',
    ]),
]})

P.append({'toc': 'Downloading reports', 'h': 'How do I download a report as a Pastor?',
          'also': 'download report, donations report, sunday lineup report, care list, check-in report, export, print lineup',
          'body': [
    ('p', 'On Home, tap **Download reports** (or **Donations report** on the Giving card). Choose a report:'),
    ('bullets', [
        '**Donations**: confirmed gifts, with donor names. Choose **For** (All gifts, Tithes and offerings, All donation drives, or one drive) and the **Period**.',
        '**Sunday lineup**: who serves and the songs, to print.',
        '**Care list**: follow-ups, in care, new accounts and birthdays.',
        '**Sunday check-ins**: the last 12 Sundays.',
    ]),
    ('p', 'Pick **PDF**, **Word** or **Excel** and tap **Download**. The donations file names who gave: keep it private. Every download is recorded in the audit log, '
          'and the care list is for the pastoral team only.'),
    ('p', 'The **Reports** page in the sidebar shows church totals (users, verified users, events, schedules, announcements, posts, and users by role). It has no export.'),
]})

P.append({'toc': 'Joyful Cares: what it is', 'h': 'What is Joyful Cares?',
          'also': 'joyful cares, care desk, pastoral care, follow up members, members who need care, absent members',
          'body': [
    ('p', '**Joyful Cares** is the Pastors\' care desk. It shows how every ministry, and every **Ministry Member** in it, is doing, and who needs a follow-up. '
          'Nothing is typed in by members: it is worked out from what SanctuaryHub already records, such as check-ins (ministry app, RFID, attendance), '
          'lineup duties and practices, excuses and substitute requests, and the Pastors\' own notes. Only Pastors (and the Super Admin) can open it.'),
    ('p', 'Each member has one status:'),
    ('bullets', [
        '**Needs follow-up**: 3 Sundays in a row without a check-in or approved excuse, or 2 missed lineup duties in 30 days.',
        '**Watch**: early signs, such as 2 Sundays in a row missed, 1 missed duty, 2 missed practices, 3 excuses or 3 substitute requests in 30 days, or Sunday attendance halved.',
        '**In care**: a Pastor has taken them into care.',
        '**Doing well**: none of the above ("Serving faithfully").',
    ]),
    ('p', 'Church Members who are not in a ministry are not listed. Every Monday morning, Pastors get the notification "Joyful Cares this week".'),
]})

P.append({'toc': 'Joyful Cares: finding people', 'h': 'How do I find who needs care in Joyful Cares?',
          'also': 'follow-ups tab, members tab, ministries tab, waiting for a pastor, overdue, search member',
          'body': [
    ('p', 'At the top are four status tiles; tap one to see those members. **Refresh** reloads. The page has three tabs:'),
    ('bullets', [
        '**Ministries**: one card per team, with Sunday attendance, the status mix, excuses and missed duties in 30 days, and **See the …** to list its members.',
        '**Members**: search "Search by name or reason", filter by ministry and by status.',
        '**Follow-ups**: **In care** (with due dates and an **Overdue** tag) and **Waiting for a Pastor** (flagged, but no Pastor has taken them yet).',
    ]),
    ('p', 'Tap a member to open their panel: "What we noticed", their last 8 Sundays, Sundays missed in a row, duties missed, excuses sent, last check-in, '
          'when a Pastor last reached out (a Chat message counts), a **Care suggestion**, the **Care** actions, a **Private note**, and their **History**.'),
]})

P.append({'toc': 'Following up a member', 'h': 'How do I follow up a member who needs care?',
          'also': 'take into care, follow up, reached out, close care, assign a pastor, prayer request follow up',
          'body': [
    ('steps', [
        'Open **Joyful Cares** > **Follow-ups** > **Waiting for a Pastor**, and tap the member.',
        'If you like, tap **Suggest a next step** for an idea and a draft message.',
        'Tap **Take into care**. Choose the **Pastor** (you are marked "(me)"), a **Follow up by** date (7 days ahead unless you change it) and an optional note. Confirm.',
        'After you contact them, tap **I reached out** and say how it went.',
        'When it is settled, tap **Close care** and add how it ended ("Care closed. Praise God!").',
    ]),
    ('bullets', [
        '**Change Pastor or date** moves the care to someone else or another day. The other Pastor is not notified automatically, so tell them.',
        '**All clear (was there)** clears flags that were a mistake. New absences will show again.',
    ]),
    ('p', 'SanctuaryHub has no separate prayer-request list. Members who need prayer may message a Pastor in Chat, or report "I need help or prayer" to the Super Admin; '
          'members Joy notices having a hard day appear in Chat\'s **Care inbox**.'),
]})

P.append({'toc': 'Care notes and the AI suggestion', 'h': 'How do I take a care note, and what does the AI suggestion see?',
          'also': 'care note, private note, pastor notes, suggest a next step, AI helper, draft message, privacy',
          'body': [
    ('p', '**Care note**: open the member in **Joyful Cares**, type in **Private note** ("Only Pastors see these notes.") and tap **Add note**. '
          'You can also add a note when you tap **I reached out**. Notes can be up to 1,500 characters and appear in the member\'s **History**.'),
    ('p', '**Suggest a next step** gives a next step (for example Send encouragement, Give them a call, Visit them, Pray with them), how soon (No rush, This week, Soon), '
          'a short summary, and a draft message in English, Tagalog or Cebuano. Tap **Message with this draft** to open Chat with it, **Copy**, or **Ask again**.'),
    ('p', 'Privacy: the AI sees only the numbers and the member\'s own excuse notes, never their name or the Pastors\' notes. A suggestion is kept until things change; '
          'then the panel asks you to ask again. Up to 40 suggestions an hour per Pastor.'),
]})

P.append({'toc': 'The Care inbox in Chat', 'h': 'What is the Care inbox in Chat?',
          'also': 'care inbox, member having a hard day, crisis, suicide, joy noticed, needs care, cared for',
          'body': [
    ('p', 'When a member writes something in Chat that sounds like they are in danger or want to die, Joy gently checks on them and lets the pastors know. '
          'An alert then appears in the **Care inbox**, a card at the top of the Chats list ("Members Joy noticed may be having a hard day"). Only Pastors can open it.'),
    ('p', 'Each card shows who may be having a hard day, what Joy noticed, what Joy suggests, and a status: **Needs care**, **… is caring**, or **Cared for**. Buttons:'),
    ('bullets', [
        '**Message** the member.',
        '**I\'ll take this**, so the other Pastors know you are caring for them.',
        '**Mark as cared for**, and **Reopen** if needed.',
        'Care notes ("only pastors see these"): type a note for the pastors and tap **Save**.',
    ]),
    ('p', 'Please respond quickly: these members may need urgent help. The NCMH Crisis Hotline in the Philippines is 1553.'),
]})

P.append({'toc': 'Uploading a sermon', 'h': 'How do I upload a sermon?',
          'also': 'upload sermon, sermon slides, sermon notes, powerpoint, pdf, add sermon, post my sermon',
          'body': [
    ('steps', [
        'Open **Sermons** (under Preaching & Worship) and tap **Upload a sermon**.',
        'Choose the file: a **PowerPoint (.ppt or .pptx) or PDF, up to 10 MB**. The title is filled in from the file name.',
        'Fill in the **Title**, **Preached on** (the most recent Sunday unless you change it; not a future date), **Preacher** (your name unless you change it), '
        'and if you like the **Bible passage** (for example Psalm 28:7) and a **Summary**.',
        'Tap **Upload**. It shows "Sermon uploaded." and every member can read it straight away.',
    ]),
    ('p', 'Sermons are slides and notes only; there is no video or audio upload. If the file is too big, save the slides as a PDF or make the pictures smaller. '
          'Only Pastors (and the Super Admin) upload sermons.'),
]})

P.append({'toc': 'Editing or deleting a sermon', 'h': 'How do I edit or delete a sermon?',
          'also': 'edit sermon, change sermon title, replace sermon file, delete sermon, remove sermon',
          'body': [
    ('p', 'On the sermon, tap **Edit** to change the title, date, preacher, passage or summary, then **Save** ("Sermon saved.").'),
    ('p', 'The file cannot be replaced while editing. To change the file, delete the sermon and upload it again.'),
    ('p', 'To delete, tap **Delete**, then **Yes, delete** ("Delete this sermon and its file?"), or **Keep it**. Any Pastor can edit or delete any sermon, and changes are recorded in the audit log.'),
    ('p', 'Members see sermons newest first, with **View** and **Download**, and search by title, preacher or passage. The member Home shows the latest sermon.'),
]})

P.append({'toc': 'Posting an announcement', 'h': 'How do I post, edit or pin an announcement?',
          'also': 'create announcement, post announcement, pin announcement, edit announcement, delete announcement, church notice',
          'body': [
    ('steps', [
        'Open **Announcements** and tap **Create Announcement** (or **Post announcement** on Home).',
        'Fill in the **Title** and **Content**. Tick **Pin this announcement** to keep it at the top.',
        'Tap **Create** ("Announcement created").',
    ]),
    ('p', 'Use the pencil to edit (then **Update**) and the trash icon to delete. Pastors and Admins can edit or delete any announcement.'),
    ('p', 'Announcements go to everyone, Guests included, on the Announcements page and on members\' Home. They are plain text, with no picture or audience choice, '
          'and posting does not send a notification.'),
]})

P.append({'toc': 'Ministry Meetings', 'h': 'How do I schedule and run a ministry meeting?',
          'also': 'schedule meeting, ministry meeting, call a meeting, remind members, cancel meeting, who is coming',
          'body': [
    ('steps', [
        'Open **Ministry Meetings** and tap **Schedule a meeting**.',
        'Fill in **What is it about?**, **Date**, **Time**, **Where**, and **Who is invited?** (some ministries, or **All ministries**). Add an agenda if you like.',
        'Tap **Schedule & notify**. Everyone invited gets a notification, and you are marked Going.',
    ]),
    ('p', 'Pastors see every ministry\'s meetings. **See who\'s coming** shows Going and Maybe, and for organisers also **Can\'t go** and **No answer**.'),
    ('p', 'The three-dot menu (**…**): **Edit details** (people coming are told if the time or place changes), remind those who have not answered (once every 6 hours), '
          '**Mark as done**, **Cancel meeting**, **Put it back on**. **Remove for good** is only for the person who set it, or an Admin.'),
]})

P.append({'toc': 'Events and member events', 'h': 'What can a Pastor do with events?',
          'also': 'create event, church events, user events, community events, member events, export registrations',
          'body': [
    ('p', '**Church events** (conferences, services, gatherings with registration) are created and run by the **Admins**. In **Events**, a Pastor browses and registers like any member. '
          'To get an event\'s registration list, use the **Export registrations** icon on Home > **Coming up** (PDF, Excel, Word or CSV, with filters such as Paid only or Still to pay).'),
    ('p', '**User Events** shows the events members created ("User-Created Events"), with who made each one and how many are going. '
          'Tap **View Details & Responses** to see who answered Going, Maybe or Not Going. Pastors can also delete a member\'s event (type its title to confirm).'),
    ('p', 'Giving a member permission to create Community Events is done by an Admin in User Management (**Event Permissions**). '
          'It can be given to Ministry Members and Pastors.'),
]})

P.append({'toc': 'ISOM Inquiries', 'h': 'How do I handle ISOM inquiries?',
          'also': 'ISOM, International School of Ministries, inquiry, enrollment, enrolled, contacted',
          'body': [
    ('p', 'People ask about ISOM (International School of Ministries) with **Inquire or Enroll** on the homepage. Their name, contact, church, role in church and message arrive in '
          '**ISOM Inquiries** (under ISOM). Pastors and Admins can open it.'),
    ('steps', [
        'Open **ISOM Inquiries**. The tabs filter by All, New, Contacted, Enrolled and Closed.',
        'Reach the person by their email or mobile number.',
        'Press **Contacted**, then **Enrolled** when they join, or **Close**.',
    ]),
    ('p', 'New inquiries also show on Home as "ISOM inquiries waiting". The app records who changed each status.'),
]})

P.append({'toc': 'Our Pastors on the website', 'h': 'How do Pastors appear on the website\'s "Our Pastors"?',
          'also': 'our pastors, pastor photo on website, meet our pastors, pastor title, senior pastor',
          'body': [
    ('p', 'The homepage\'s **Our Pastors** shows Pastor accounts that are marked to appear on the website, with their title (Senior Pastor, Associate Pastor, Head Pastor or Youth Pastor) '
          'and their profile photo. Senior Pastors share one card. Tapping a pastor offers **Plan your visit** and **Message us**.'),
    ('p', 'To change your photo, update your profile picture in **My Profile**. Titles are set by an Admin in User Management. '
          'Whether a pastor appears, and in what order, is set by the system administrator.'),
    ('p', 'Our pastors: Senior Pastors **Dr. Weldon Pior** and **Dr. Dorothy Pior**; Associate Pastors **Ptr. Gracelyn Gambe** and **Ptr. Eldan Gambe**; Youth Pastor **Ptr. Psalm Gambe**.'),
]})

P.append({'toc': 'Pinning posts and Chat News', 'h': 'What else can Pastors do in the Community Hub and Chat?',
          'also': 'pin a post, community hub, chat news, post news, message members',
          'body': [
    ('bullets', [
        '**Community Hub**: Pastors can **Pin Post** to keep a post at the top for everyone.',
        '**Chat** > **News**: Pastors and Admins post church news there; members read it.',
        '**Chat**: message any verified member privately. From Joyful Cares, **Message with this draft** opens Chat with a draft ready.',
        '**People to greet** on Home: greet new accounts and birthday celebrants with the Message button.',
    ]),
]})
