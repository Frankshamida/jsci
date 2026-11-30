DOC = {
    'file': 'How to use SanctuaryHub · Admins',
    'title_full': 'How to use SanctuaryHub · Admins',
    'about': 'Step-by-step help for Admins and the Super Admin: accounts and roles, events, RFID, accommodation, giving, publishing, Joy AI and system settings.',
    'kicker': 'SANCTUARYHUB GUIDE · FOR ADMINS',
    'title': 'How to use SanctuaryHub',
    'subtitle': 'Admins',
    'intro': [
        'This guide is for the Admins and the Super Admin of Joyful Sound Church International. It explains the office pages of SanctuaryHub: '
        'accounts and roles, ministries and attendance, first-time visitors, events and registrations, RFID cards, accommodation, giving, '
        'publishing, Joy AI, and the Super Admin\'s system settings.',
        'Words in bold are the exact names of pages and buttons on the screen. Some steps are for the Super Admin only; they are marked.',
    ],
    'pages': [],
}
P = DOC['pages']

P.append({'toc': 'The Admin\'s sidebar', 'h': 'What pages do Admins and the Super Admin have?',
          'also': 'admin dashboard, admin sidebar, super admin pages, admin menu',
          'body': [
    ('p', 'An Admin\'s sidebar has **Home** and **Live**, then: **People** (User Management, Ministry Management, Attendance, First-time Visitors, ISOM Inquiries), '
          '**Events** (Events, Community Events, Events RFID, Accommodation, My Events, User Events), **Giving** (Gifts, Donation drives, Payment methods, and the Give pages), '
          '**Publishing** (Announcements, News, Sermons, Social Media, Developers, Joy\'s Knowledge), **Worship & Ministry**, **Community**, **Reports** and **Resources** '
          '(Bible Reader, Spiritual Assistant).'),
    ('p', 'The **Super Admin** also has Joyful Cares, Roles & Permissions, Permissions Control, System Config, Joy AI (all of its tabs), ISOM Management, '
          'Terms & Conditions, Audit Logs and Cloudinary Usage.'),
    ('p', 'Only the Super Admin can give or change roles and delete accounts. Admins verify accounts, edit details, and run events, giving and publishing. '
          'Sermons are uploaded by Pastors; an Admin can view and download them.'),
]})

P.append({'toc': 'User Management: finding accounts', 'h': 'How do I find an account in User Management?',
          'also': 'user management, find a member, search users, unverified accounts, deactivated, member list',
          'body': [
    ('p', 'Open **User Management** (under People). Search with "Search by name, email, or member ID...", and filter by role, ministry and status '
          '(**Verified**, **Unverified**, **Deactivated**); **Clear Filters** resets them. The table shows 15 accounts a page.'),
    ('p', 'Each row has a **Manage** menu: **Edit User**, **Event Permissions** (Ministry Members and Pastors), **Verify User** (when unverified), '
          '**Activate** / **Deactivate**, **Reset Password**, and for the Super Admin **Add Role**, **Change Main Role** and **Delete User**.'),
    ('p', 'People who sign up themselves start as **Guest** and **Unverified**. The Admin Home shows how many accounts are waiting to be verified. '
          'Members are told the office checks new accounts within 24 to 48 hours.'),
]})

P.append({'toc': 'Approving a new sign-up', 'h': 'How do I verify a new account and make them a Church Member?',
          'also': 'verify user, approve account, approve sign up, make member, guest to member, set role, welcome new member',
          'body': [
    ('steps', [
        'In **User Management**, filter Status by **Unverified**.',
        'Open the person\'s **Manage** menu, choose **Verify User**, and confirm with **Yes, Verify**. They get "Your Account Has Been Verified".',
        '**Super Admin:** the Role column now shows **Guest · Set role**. Click it, pick the role (for example **Church Member**), and confirm with **Yes, Change Role**. '
        'They get "Your Role Has Been Updated".',
    ]),
    ('p', 'An account must be verified before its role can change ("Verify first"), and active ("Activate first"). Verifying alone keeps the person a Guest: '
          'the Super Admin must still set the role. For a Ministry Member, the Super Admin also adds where they serve (see "ministries and positions").'),
]})

P.append({'toc': 'Creating an account', 'h': 'How do I add a new member account myself?',
          'also': 'create user, add member, new account, register someone, add user',
          'body': [
    ('steps', [
        'In **User Management**, click **Create User**.',
        'Fill in **First Name**, **Last Name**, **Email Address**, **Password** and **Role**. Choosing Ministry Member opens **Ministry Roles**; choosing Pastor asks for a **Pastor Title**.',
        'Click **Create** ("User created successfully").',
    ]),
    ('p', 'Accounts made here are **verified and active straight away**. Give the person their email and password, and ask them to change the password in '
          '**My Profile** > **Sign-in & security**.'),
    ('p', 'Errors: the email already exists; or the full name is already another account\'s ("add a middle name or initial"), because lineups record people by name.'),
]})

P.append({'toc': 'Ministries, positions and Schedule Plotter', 'h': 'How do I set a member\'s ministries, positions or Schedule Plotter switch?',
          'also': 'assign ministry, add to ministry, ministry roles, positions, song leader, head usher, schedule plotter, edit user',
          'body': [
    ('p', 'Open **Manage** > **Edit User** (or the Ministry Member set-up when the Super Admin gives the role). Under **Ministry Roles**, click **Add Ministry Role** and pick a card:'),
    ('bullets', [
        '**Singer (PAW)**: Song Leader, Backup Singer. **Musician (PAW)**: Music Director, Keyboard, Bass, Drummer, Guitarist.',
        '**Dancer (PAW)**: Head Dancer switch. **Usher**: Head Usher switch.',
        '**Media**: Media Head, Lyrics, Media Live, Graphics, Technical, Social Media.',
    ]),
    ('p', 'Tick at least one position on each card; the trash icon removes a card. Turn on **Schedule Plotter** for the person who plans the monthly lineup. '
          'Click **Save Changes**. The form warns before anything is removed.'),
    ('p', 'Pastor titles: Senior Pastor, Associate Pastor, Head Pastor, Youth Pastor. Members join their ministry\'s Chat group and pages automatically.'),
]})

P.append({'toc': 'Roles (Super Admin)', 'h': 'How do I change a member\'s role? (Super Admin)',
          'also': 'change role, add role, main role, promote to pastor, make admin, remove role, roles',
          'body': [
    ('p', 'The six roles: Guest, Church Member, Ministry Member, Pastor, Admin, Super Admin. An account can hold more than one; its main role is the highest.'),
    ('bullets', [
        '**Add Role**: Manage > **Add Role**, pick the role, then **Add Role** (or **Continue** to set up a Ministry Member or Pastor). Church Member and Ministry Member cannot be held together.',
        '**Change Main Role**: Manage > **Change Main Role**, pick it, **Continue**. The confirmation lists anything that will be deleted (for example ministry roles, which takes them off the Praise & Worship lineups), then **Yes, Change Role**.',
        '**Remove an added role**: click the × on its pill, then **Yes, Remove Role**.',
    ]),
    ('p', 'The member gets "Your Role Has Been Updated". You cannot change your own role. **Roles & Permissions** only shows each role\'s permissions; it has no buttons.'),
]})

P.append({'toc': 'Event permissions, deactivating, passwords', 'h': 'How do I give event permissions, deactivate an account or reset a password?',
          'also': 'event permissions, my events, deactivate user, activate, reset password, delete user, forgot password for member',
          'body': [
    ('bullets', [
        '**Event Permissions** (Ministry Members and Pastors only): Manage > **Event Permissions**, tick the types (Event, Meeting, Bible Study, Prayer Meeting, Fellowship, Outreach, Workshop, Other), **Save Permissions**. A **My Events** page appears in their sidebar.',
        '**Deactivate**: Manage > **Deactivate** > **Yes, Deactivate**. They cannot sign in, and their church ID stops being valid. **Activate** turns the account back on as Verified.',
        '**Reset Password**: Manage > **Reset Password**, type the new password twice (8+ characters), **Save Password**. No email is sent: give the member the new password yourself. Members can also reset it themselves with **Forgot Password?**.',
        '**Delete User** (Super Admin): permanent and cannot be undone.',
    ]),
]})

P.append({'toc': 'Ministry Management and Attendance', 'h': 'How do I create a ministry or mark attendance?',
          'also': 'ministry management, create ministry, attendance, mark present, absent, late, excused, quick mark',
          'body': [
    ('p', '**Ministry Management**: click **Create Ministry**, fill in the **Name** and **Description**, and click **Create**. The list shows each ministry and whether it is active. '
          'People are put in ministries from User Management, not here. These ministries are the choices in Ministry Meetings\' "Who is invited?".'),
    ('steps', [
        '**Attendance**: pick a **Date** and click **Load**.',
        'In **Quick Mark**, press **P**, **A**, **L** or **E** (Present, Absent, Late, Excused) for each person.',
        'Marked people move to "Records for" that date.',
    ]),
    ('p', 'Attendance also comes from RFID taps (Events RFID, Members mode, "Mark present on tap") and from GPS check-in in the JSCI Ministry app. '
          'Note: before 8:00 AM, the date may show as yesterday; check it before marking.'),
]})

P.append({'toc': 'First-time Visitors', 'h': 'How does the office follow up first-time visitors?',
          'also': 'first-time visitors, plan your first visit, visit request, saved a seat, visitor question, follow up visitors',
          'body': [
    ('p', 'When someone uses **Plan Your First Visit** on the homepage, every Admin, the Super Admin and the Head Usher get a notification. Open **First-time Visitors**.'),
    ('steps', [
        '**Coming soon** lists the seats saved for each upcoming service (with guests and children).',
        'On **New**, contact the visitor with **Email**, **Call** or **Text**.',
        'Set **Contacted**, add a note for the team, and **Save**. After the visit, set **Welcomed**; use **Closed** for spam or dead ends.',
    ]),
    ('p', 'Tabs: New, Contacted, Welcomed, All (closed ones are under All). Visitors get no automatic email or text: the team reaches out.'),
]})

P.append({'toc': 'Creating an event: basics', 'h': 'How do I create a church event? (part 1: basics, date, registration)',
          'also': 'create event, new event, add event, conference, event editor, draft it with Joy',
          'body': [
    ('p', 'Only Admins and the Super Admin create church events. In **Events**, click **Create Event**. The editor has six steps: Basics, When & where, Registration, Pricing, Merchandise, Review.'),
    ('steps', [
        '**Basics**: add a **Picture** (JPG/PNG up to 5MB, ideally 1080×1380), the **Title** and **Description**. **Draft it with Joy** writes a first draft from one line ("Undo all" reverts it). '
        'Choose **Published** or **Hidden**, and **Who Can Join** (all roles or specific roles).',
        '**When & where**: the start (and end) date and time, sessions for events of several days, and the place on the map, with the venue name, city and province.',
        '**Registration**: turn on **Require registration for this event**, then the **Max Participants**, **Registration Opens** and **Registration Deadline**, and a contact person and number.',
    ]),
    ('p', 'The editor checks your work, for example "Add a picture", "Give the event a name", or "That date has passed".'),
]})

P.append({'toc': 'Creating an event: pricing and payment', 'h': 'How do I set an event\'s fee, age prices, early bird and payment? (part 2)',
          'also': 'event fee, price, early bird, age group price, payment channels, refund policy, merchandise, walk-in price',
          'body': [
    ('steps', [
        '**Pricing**: tick **This event has a registration fee**. Add age groups (name, ages, price) if prices differ by age, for example Adults, 6-10 Yrs Old and Kids (5 Below).',
        'Optionally set an **Early Bird Price** and deadline, a **Payment Deadline**, **Payment Instructions** and a **Refund Policy**. Allow payment on the day with an on-site price if you like.',
        'Under **Where can attendees pay?**, pick the payment channels (set them up first in **Payment methods**). Paid extras, such as accommodation, get an **Additional Fee**.',
        '**Merchandise**: add items to sell, if any. **Review**, then save.',
    ]),
    ('p', 'The early-bird price is applied automatically until its deadline. Children\'s groups register under a parent or guardian.'),
]})

P.append({'toc': 'Registrations: payments and cancellations', 'h': 'How do I verify event payments and handle cancellation requests?',
          'also': 'verify payment, registrations, proof of payment, payment under review, cash, refund, cancellation request, walk-in',
          'body': [
    ('p', 'In **Events**, open the event\'s **Registrations**. Its tabs are **Registrations**, **Walk-In Registrations**, **Event Kit**, **Accommodation** (when the event has extras) and **Payments**.'),
    ('bullets', [
        '**Online payments**: open a row\'s menu, check the **Proof**, then **Verify**. The **Payments** tab also lists every receipt waiting to be checked ("Online Payment Verification"). Members see **Payment Under Review** until then, and **Confirmed** after.',
        '**Cash**: when the person pays at the desk, use **Collect Cash & Verify**.',
        '**Cancellation requests**: the row shows "cancellation requested"; choose **Process Refund**. Members are promised an answer within 2 working days.',
        '**Generate ID** makes the attendee\'s event ID.',
    ]),
    ('p', 'The export button downloads the list as PDF, Excel, Word or CSV, filtered by All attendees, Paid only, Still to pay, Awaiting verification, Marked attended, and more.'),
]})

P.append({'toc': 'Events RFID: member cards', 'h': 'How do I register RFID cards for members?',
          'also': 'RFID, card, tap card, register card, lost card, rfid reader, members mode, attendance tap',
          'body': [
    ('p', 'Open **Events RFID** and choose **Members** mode. Readers that work: a USB reader (click **Focus scan box** first), an Arduino RC522 board '
          '(Chrome or Edge on a computer), phone NFC (**Start scanning**), or type a card number and **Look up**.'),
    ('steps', [
        'Tap an unregistered card. "Register this card" opens.',
        'Under "Who does it belong to?", search for the member, add a label if you like, and click **Register card**.',
    ]),
    ('p', '**Registered cards** lists each card with its last use. Use **Mark lost** / **Reactivate**, or **Remove** (it stops working at once). '
          'A card already registered to someone must be removed from them first. Tick **Mark present on tap** to record attendance with each tap.'),
]})

P.append({'toc': 'Events RFID: event check-in', 'h': 'How do I hand out event cards and check people in at the door?',
          'also': 'event check-in, assign RFID, door check-in, registration verifiers, card stock, walk-in cards, check-in screen',
          'body': [
    ('steps', [
        'In **Events RFID**, choose **Events** mode and pick the event. Only verified registrations are listed.',
        'To give a card: click **Assign RFID** next to the person, then tap the card ("Card given to …"). **Take back** removes it.',
        'At the door, with nobody selected, a tap checks the person in ("checked in for Day N"). Unpaid registrations are refused ("not verified yet").',
    ]),
    ('bullets', [
        '**Registration Verifiers**: committee members who start Registration Verification at the door by tapping their card (**Add Verifier**).',
        '**RFID Card Stock**: blank cards for Walk-In Registration (**Add Cards**, then tap them one after another).',
        'Screens: **Name screen** opens the door check-in display; the meals counter has its own screen; **QR screen** shows attendees the payment QR.',
    ]),
]})

P.append({'toc': 'Accommodation: hotel and rooms', 'h': 'How do I set up an event\'s hotel and rooms?',
          'also': 'accommodation, rooms, hotel, add room, beds, room board, rooming list, assign room',
          'body': [
    ('steps', [
        'Open **Accommodation**, pick the event and click **Manage Rooms**.',
        'Click **Set Hotel**: the hotel name and address attendees will see (leave it blank to show the event venue). **Save Hotel**.',
        'Click **Add Room**: the type of room, floor, room number(s) (commas make several rooms at once), beds, how many pax, notes. Then **Add room**.',
    ]),
    ('p', 'Open a room to **Assign** an attendee, add someone who is not an attendee (for example a speaker), or **Reserve a bed**. On a person: **Exempt** (people serving; their fee or room is waived), '
          '**Kid** (shares an adult\'s bed), **Move to…**. A room can be edited, removed, or have beds kept back.'),
    ('p', '**Import list** reads the hotel\'s list (xlsx, csv, docx or pdf) and matches names; **Export list** and **Live sheet** share the rooming list. Attendees find their room at /accommodation.'),
]})

P.append({'toc': 'Giving: confirming gifts', 'h': 'How do I confirm a gift that was given online?',
          'also': 'confirm gift, treasurer, tithes received, pending gift, verify giving, thank-you email, gifts page',
          'body': [
    ('p', 'Online gifts always arrive **pending**. Open **Giving** > **Gifts**; it opens on **To confirm** when anything is waiting (the sidebar badge counts them).'),
    ('steps', [
        'Find the amount and reference number in the church\'s GCash, Maya or bank history first.',
        'Click **Confirm**, check the amount, giver, method and reference, and keep **Email the giver a thank-you** on.',
        'Click **Yes, it arrived**. The giver is emailed their receipt, and a donation counts toward its drive\'s jar.',
    ]),
    ('bullets', [
        '**Not found** marks it failed. You can add "A note for the giver", shown on their receipt.',
        '**Mark refunded** (confirmed gifts only), **Resend thank-you**, **Copy thank-you link**, **View receipt**, **Edit details**, **Delete** (prefer marking it failed, to keep a record).',
        '**Record a gift** adds a gift given in person (cash, card…): amount, fund (Tithes, Offering or Donation), drive, method, giver (blank = anonymous).',
    ]),
]})

P.append({'toc': 'Donation drives', 'h': 'How do I create a donation drive?',
          'also': 'donation drive, fundraising, appeal, jar, campaign, building fund, create a drive',
          'body': [
    ('steps', [
        'Open **Giving** > **Donation drives** and click **Create a drive**.',
        'Fill in the **Title**, **One line about it**, **The story**, and up to 8 **Photos** (the first is the cover; **Make cover** changes it).',
        'Set a **Goal** (the jar is full at the goal; with none, each donation shows as a heart) and an optional end date.',
        'Keep **Show on the website** and **Feature it** on, and click **Create drive** (or **Save as hidden**).',
    ]),
    ('p', 'A drive has its own page at /donation, and a featured drive also shows on the homepage, the News and the Community Hub until it ends. '
          'Tabs: All, Taking gifts, Ended, Hidden. Deleting a drive keeps its gifts.'),
]})

P.append({'toc': 'Payment methods', 'h': 'How do I add GCash, Maya or a bank account for payments?',
          'also': 'payment methods, mode of payment, add gcash, add bank account, QR code, payment channel',
          'body': [
    ('steps', [
        'Open **Giving** > **Payment methods** and click **Add a method**.',
        'Choose the **Type**: Bank Transfer, Online Payment (for example GCash or Maya) or Cash, and name it.',
        'For bank and online methods, add the **Account Number**, **Account Name** and a **QR Code** (optional). For cash, write the payment instructions.',
        'Add a logo and colour if you like, set **Visible to payers**, and click **Add Payment Method**.',
    ]),
    ('p', 'Only methods switched on are offered to people. The Give pages show the bank and online methods; cash is offered only for events. '
          'A method used by an event cannot be deleted ("Used by N events"): hide it instead.'),
]})

P.append({'toc': 'News and the News Studio', 'h': 'How do I write and publish church news?',
          'also': 'news, article, publish news, news studio, AI writer, poster, church news page',
          'body': [
    ('p', 'Open **News** and click **Create New Article** to open the **News Studio**. Add blocks from the **Library** (text, images, quotes, a gallery, an event, a button), '
          'and fill in **Settings** (title, summary, topic, tags, featured image, author, translations).'),
    ('bullets', [
        '**AI Writer** drafts the article from what it is about and the key facts, and can translate to Tagalog and Bisaya.',
        'Drafts save themselves every 20 seconds. **Publish** puts it on the News page; once published, changes go live only when you press **Update**.',
        '**Make poster** designs a poster (AI fill, PNG or JPG download).',
        'On the News list: Edit, View, Feature, Publish/Unpublish, Delete.',
    ]),
    ('p', 'Before publishing, the article needs a title and a short summary.'),
]})

P.append({'toc': 'Social Media: live streams and videos', 'h': 'How do I post the Sunday live stream or a Midweek video?',
          'also': 'social media, live stream, go live, facebook live, post a video, midweek video, sunday service stream',
          'body': [
    ('steps', [
        '**Sunday live**: open **Social Media** > **Sunday Service** and click **Post a live stream**.',
        'Paste the Facebook embed code or link (on Facebook: the three-dot menu > Embed > Copy code). The Facebook live must be Public.',
        'Add the date, speaker, title and message, switch on **Live now** and **Show on the website**, and click **Post and go live**.',
    ]),
    ('p', 'Only one service is live at a time. It plays on **Live** in the dashboard and on /sunday-service, with chat and hearts. Deleting a stream also deletes its hearts and comments.'),
    ('p', '**Midweek video**: **Social Media** > **Midweek Service** > **Post a video**, then the Facebook link, date, speaker, title, message and a thumbnail; **Post video**. Only Facebook links are accepted.'),
]})

P.append({'toc': 'Joy AI: teaching Joy', 'h': 'How do I teach Joy? (Joy\'s Knowledge)',
          'also': 'joy knowledge, upload document, teach joy, add a note, add a link, audience, everyone, members, leaders',
          'body': [
    ('p', 'Open **Joy\'s Knowledge** (the Super Admin\'s page is called **Joy AI**) > **Knowledge**. Pick who a document is for under **Add for**: '
          '**Everyone** (homepage visitors too), **Members** (anyone signed in to the church) or **Leaders** (Ministry Members, Pastors and Admins).'),
    ('bullets', [
        'Drop files on the box: PDF, Word (.docx), text, Markdown or CSV, up to 4 MB each. Uploading a file with the same name replaces the old copy.',
        '**Or write a note for Joy**: a title and the text, then **Add note**.',
        '**Add a link Joy can share**: the https:// address and what it is for, then **Add link**.',
        'On each document: click the audience to change it, switch **In use** on or off, **View text**, or **Remove**.',
    ]),
    ('p', 'Joy repeats anything in a document to everyone it is for. Never upload phone numbers, addresses, account numbers, giving records, prayer requests or passwords. '
          'A scanned PDF with no selectable text cannot be read.'),
]})

P.append({'toc': 'Joy AI: unanswered questions and testing', 'h': 'How do I answer the questions Joy could not answer?',
          'also': 'unanswered questions, test joy, joy overview, write an answer, ignore question, questions this week',
          'body': [
    ('steps', [
        'Open **Joy\'s Knowledge** > **Unanswered**. It lists questions Joy was unsure about, with no names, and how often each was asked.',
        'Click **Write an answer**, type the answer, choose who it is for (Everyone, Members or Leaders), and click **Save to Joy\'s Knowledge**.',
        'It becomes a note titled "Answer: …", and the row shows **Joy knows now**. **Ignore** hides a question.',
    ]),
    ('p', '**Overview** shows the questions this week, how many were answered from documents, and which documents Joy used most. '
          '**Test Joy** asks a question as a visitor, a member or a ministry leader and shows which documents she read. Tests are not counted.'),
]})

P.append({'toc': 'Joy AI: settings (Super Admin)', 'h': 'How do I change how Joy behaves? (Super Admin)',
          'also': 'joy settings, behaviour, starters, memory, tone, languages, questions per day, turn off joy',
          'body': [
    ('p', 'These tabs are for the Super Admin only; Admins see them greyed out.'),
    ('bullets', [
        '**Starters**: up to 4 "Try asking" questions for each page. **Use the suggested ones** restores the defaults.',
        '**Behaviour**: Joy on the homepage and in the dashboard (on/off); how she sounds (Warm and brief, Friendly and detailed, Formal); '
        'the longest dashboard answer (2 to 6 sentences); languages (English always, Tagalog, Cebuano); questions per person a day (5 to 300, default 40; homepage visitors get three times that).',
        '**Memory**: remember the conversation across pages; tell Joy who is asking; let people ask Joy to remember things (off by default; up to 20 notes each, kept 30 days, 90 days or 1 year).',
    ]),
    ('p', 'Always on, whatever the settings: Joy never asks for passwords, codes or payment details, never shares account numbers, never changes an account, '
          'and never gives Member or Leader documents to visitors.'),
]})

P.append({'toc': 'Spiritual Assistant, Reports, Audit Logs', 'h': 'What are the Spiritual Assistant, Reports and Audit Logs?',
          'also': 'spiritual assistant, reports, audit logs, statistics, activity log, who changed what',
          'body': [
    ('bullets', [
        '**Spiritual Assistant** (Admins): an AI to ask spiritual questions, separate from Joy. Type or use the microphone; **Voice On/Off** reads replies aloud; **Clear History** wipes it. History stays in that browser only.',
        '**Reports**: totals of users, verified users, events, schedules, announcements and posts, and users by role. It has no export; Pastors download reports from their Home.',
        '**Audit Logs** (Super Admin): the 100 newest actions (time, user, action, details), read-only.',
        '**Cloudinary Usage** (Super Admin): monthly credits, storage and bandwidth for uploaded files; it turns amber at 75% and red at 90%.',
    ]),
]})

P.append({'toc': 'Permissions Control (Super Admin)', 'h': 'How do I use Permissions Control? (Super Admin)',
          'also': 'permissions control, turn off feature, hide page, access password, disable feature for role',
          'body': [
    ('p', '**Permissions Control** hides pages and buttons for a role. It can only take access away, never give a role a page it does not have, and it never affects the Super Admin.'),
    ('steps', [
        'First set an access password: **My Profile** > **Sign-in & security** > **Admin Access Password**, then **Set Access Password**.',
        'Open **Permissions Control** and enter that password in **Restricted Access**.',
        'Pick a role, search the features, and flip a toggle. Each change saves at once. **Enable All**, **Disable All** and **Reset** ask first.',
    ]),
    ('p', 'It locks again with **Lock**, or when you leave the page. Others may need to reload to see a change.'),
]})

P.append({'toc': 'System Config, ISOM, Terms (Super Admin)', 'h': 'How do I change the website\'s branding, homepage sections, ISOM page or Terms? (Super Admin)',
          'also': 'system config, branding, homepage sections, hide section, hero video, ISOM management, classes begin, terms and conditions',
          'body': [
    ('bullets', [
        '**System Config** > **Site Branding**: show the church name or "SanctuaryHub platform". **Homepage Sections**: show or hide This Week, Church News, Upcoming Events, Plan Your Visit, Welcome & Our Pastors, Community Hub, Find Your Place, ISOM, Give, Visit Us and the closing banner. **Public Hero Section**: image carousel or video.',
        '**ISOM Management**: the subtitle, **Classes Begin** date, highlight bullets, About ISOM and the carousel images; **Save Changes**.',
        '**Terms & Conditions**: edit the text and **Save Changes**; **Preview Page** opens /terms.',
    ]),
]})
