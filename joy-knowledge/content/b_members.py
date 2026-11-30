DOC = {
    'file': 'How to use SanctuaryHub · Members',
    'title_full': 'How to use SanctuaryHub · Members',
    'about': 'Step-by-step help with the SanctuaryHub dashboard for signed-in church members.',
    'kicker': 'SANCTUARYHUB GUIDE · FOR MEMBERS',
    'title': 'How to use SanctuaryHub',
    'subtitle': 'Members',
    'intro': [
        'SanctuaryHub is the online home of Joyful Sound Church International. This guide explains, step by step, '
        'what a signed-in Church Member can do in the dashboard: watch the services, register for events, give, '
        'chat, read the Bible and more. Ministry Members, Pastors and Admins have their own guides for the extra pages they see.',
        'Words in bold are the exact names of pages and buttons on the screen.',
    ],
    'pages': [],  # filled below
}

P = DOC['pages']

P.append({'toc': 'Getting around the dashboard', 'h': 'How do I find my way around the dashboard?',
          'also': 'sidebar, menu, where is, dashboard home, log out, logout, sign out, dark mode, light mode',
          'body': [
    ('p', 'After you sign in you land on the dashboard. A Church Member\'s sidebar has **Home** and **Live** at the top, then these groups:'),
    ('bullets', [
        '**Church Life**: Announcements, Events, Community Events, Sermons, Weekly Schedule, Recordings (and My Events, if an Admin allowed you to create events).',
        '**Community**: Community Hub and Chat.',
        '**Give**: Tithes & Offerings, Donations and My giving.',
        '**Resources**: Bible Reader.',
        '**Reports**.',
    ]),
    ('p', '**Home** shows shortcuts, what needs your attention (event payments to finish, unread chats, gifts being confirmed, new announcements), '
          'the next service, your events, your giving, the latest sermon and the verse of the day.'),
    ('p', 'At the bottom of the sidebar: the **Notifications** bell, and your **account card** (your photo and name). Tap the card to open **My Profile**. '
          'To sign out, press **Logout** and confirm. Dark or light mode is in **My Profile** > **Preferences** > **Appearance**.'),
]})

P.append({'toc': 'Account verification', 'h': 'Why can\'t I open some pages? (account verification and roles)',
          'also': 'please wait for account verification, locked page, can\'t open Community Hub or Chat, not verified, account under review, become a member, Guest account',
          'body': [
    ('p', 'Every new account starts as a **Guest** and is reviewed by the church office, usually within **24 to 48 hours**. '
          'Two steps happen: an **Admin verifies** the account (you get the notification "Your Account Has Been Verified"), and then the '
          '**Super Admin sets your role**, for example **Church Member** (you get "Your Role Has Been Updated").'),
    ('p', 'Until your account is verified, most pages show "Please wait for account verification to access this feature"; Home, Live and Give still work. '
          'A Guest can use Home, Live, Events, Announcements, Give, Bible Reader and My Profile. The Community Hub and Chat open once you are a member.'),
    ('p', 'If a page says "This page is not part of your role", it belongs to another role (for example a ministry or an admin page).'),
    ('p', 'Waiting longer than expected? Tap **Message the church office** on your Home page (it opens Messenger), or ask at a service.'),
]})

P.append({'toc': 'Notifications', 'h': 'What do the notifications tell me?',
          'also': 'bell, notification, alerts, mark all read, unread',
          'body': [
    ('p', 'The **Notifications** bell is at the bottom of the sidebar. The red badge counts unread ones. Tap a notification to open the page it is about; '
          '**Mark all read** clears the badge. The list refreshes about once a minute.'),
    ('p', 'Members are notified when their account is verified, when their role changes, about replies to their reports, and about their orders. '
          'Ministry Members also get lineup, substitute and meeting notices.'),
    ('p', 'New events and announcements do not send a notification: check **Events** and **Announcements**, or the **Home** page, which shows new announcements from the last 7 days.'),
]})

P.append({'toc': 'My Profile: photo and details', 'h': 'How do I update my profile, photo or birthday?',
          'also': 'edit profile, change my name, profile picture, birthday, life verse, emergency contact, about me',
          'body': [
    ('p', 'Tap your **account card** at the bottom of the sidebar to open **My Profile**. Its tabs are **My ID**, **About me**, **My ministry**, '
          '**Sign-in & security** and **Preferences**.'),
    ('bullets', [
        '**Photo**: tap your picture, then **Upload Photo** (JPEG, PNG, WebP or GIF). Crop it and tap **Save Photo**. You can also share it to the Community Hub.',
        '**About me**: change your **First name**, **Last name**, **Birthday** and **Life verse** (pick a version and type a reference such as Jeremiah 29:11; the words fill in). Members get an **Emergency contact** too. Then tap **Save**.',
        'Your email, Member ID, role and account status are kept by the church office: ask an Admin to change them.',
        '**My ministry** shows where you serve. It cannot be changed here: ask your ministry head or the church office.',
    ]),
    ('p', 'Who sees what: other members see your name, photo, role and posts, and only the day and month of your birthday. '
          'Your emergency contact is seen only by you and the church office.'),
]})

P.append({'toc': 'Password and sign-in', 'h': 'How do I change my password or reset a forgotten one?',
          'also': 'change password, forgot password, reset password, OTP, cannot log in, Google sign in, set a password',
          'body': [
    ('p', '**Change it**: open **My Profile** > **Sign-in & security**. Type your **Current Password**, then the **New Password** twice '
          '(at least 8 characters), and tap **Update Password**.'),
    ('p', '**Signed up with Google?** You may have no password yet: on the same tab, use **Set a password** so you can also sign in with your email. '
          'You need a password to sign in to the JSCI Ministry app.'),
    ('p', '**Forgot it?** On the login page tap **Forgot Password?**:'),
    ('steps', [
        'Type your email and tap **Send OTP Code**.',
        'Enter the 6-digit code from your email (check spam too) and tap **Verify OTP**. The code lasts 10 minutes.',
        'Type your new password twice and tap **Reset Password**, then sign in.',
    ]),
    ('p', 'Too many wrong tries locks sign-in for a few minutes. A deactivated account cannot sign in: contact the church office.'),
]})

P.append({'toc': 'My church ID', 'h': 'Where is my church ID card?',
          'also': 'church ID, member ID, ID card, QR code at the door, lost ID, print my ID',
          'body': [
    ('p', 'Open **My Profile** > **My ID**. It shows your church ID, front and back. Tap **QR code** to show it to the usher at the door, '
          'or use **Download** or **Print**.'),
    ('bullets', [
        'Lost your card? Tap **Report lost card**. Its QR code and door tap-in stop working at once, and the church office is asked to print you a new card.',
        'Your ID appears once the church office verifies your account.',
        'Church IDs are for members. A Guest can ask the church office about becoming a member.',
    ]),
]})

P.append({'toc': 'Asking Joy in the dashboard', 'h': 'How can Joy help me in the dashboard?',
          'also': 'Joy, ask Joy, assistant, chatbot, AI, help, remember',
          'body': [
    ('p', 'Joy is in the corner of every dashboard page ("Ask Joy, your SanctuaryHub guide"). She knows which page you are on and your role, '
          'your next lineups, and the events you registered for, so you can ask things like "When do I serve next?" or "Where is my ticket?". '
          'When she names a page you can open, an **Open** button takes you there.'),
    ('bullets', [
        'She answers in English, Tagalog or Cebuano: just write in your language.',
        'Each person can ask her a set number of questions a day (40 unless the church changes it).',
        'She never asks for passwords, codes or payment details, and she cannot change your account for you.',
        'If the church has switched it on, you can ask her to remember something ("Remember that…"). Joy\'s three-dot menu (**…**) > **What Joy remembers** lets you make her forget.',
        'If she does not know an answer, the church office will be able to see the question (without your name) and teach her.',
    ]),
]})

P.append({'toc': 'Live: watching the Sunday Service', 'h': 'How do I watch the Sunday Service live?',
          'also': 'watch online, livestream, live service, manood ng live, tan-aw sa live',
          'body': [
    ('p', 'Open **Live** in the dashboard sidebar, near the top under Home. The **Sunday Service** tab plays the '
          'service right inside SanctuaryHub, live every **Sunday at 9:00 AM** (Philippine time). When nothing is live, '
          'it shows the latest service as a **Replay**, with a countdown to the next one ("Next live Sunday, 9:00 AM").'),
    ('p', 'Any account can watch, even a free Guest account. The website page **Sunday Service** (/sunday-service) plays it too; '
          'there, someone who is not signed in sees **Log in to watch** and **Create a free account**.'),
    ('bullets', [
        'Not playing? Tap **Open on Facebook** and watch it there.',
        '**Share** copies the link to the service ("Link copied").',
        '**Past Sundays**, below the video, lists earlier Sunday services. They play right there in the app.',
        'If you are watching an older service while one is live, a banner says so, with **Watch live**.',
        'A deactivated account cannot watch. Please contact the church office.',
    ]),
]})

P.append({'toc': 'Live chat and hearts', 'h': 'How do I send hearts and chat during the live service?',
          'also': 'live chat, comment on the service, heart, react, comments',
          'body': [
    ('p', 'While you watch on **Live**, the panel beside the video is the **Live chat** (on a replay it is called **Comments**). '
          'Type in "Say something to the church family…" and press **Enter** to send. A comment can be up to 1,000 characters.'),
    ('bullets', [
        'Tap the heart under the video (**Send a heart**) to send one heart for that service. Tap it again to take it back.',
        'On a comment you can tap its heart to like it, tap **Reply** to answer it, or tap the trash icon on your own comment to delete it.',
        'The chat refreshes every few seconds during a live service, so new comments can take a moment to appear.',
    ]),
    ('p', 'Joy keeps the chat kind. If a comment might hurt someone, it is not posted and you are asked to say it more kindly. '
          'If you write about something heavy you are going through, it is not posted publicly; instead you are invited to '
          '**Talk to a Pastor** privately in Chat.'),
    ('p', 'Below the video there is also a **Tithes & Offering** strip, so you can give during the service by GCash, Maya or bank transfer.'),
]})

P.append({'toc': 'Midweek and past services', 'h': 'Where can I watch the Midweek Service and past services?',
          'also': 'midweek service video, past services, replay, special services, Wednesday service',
          'body': [
    ('p', 'Open **Live** and choose the **Midweek Service** tab. It shows the latest Online Midweek Service or Special Service, '
          'with shelves of **Midweek Services**, **Sunday Service videos**, **Special Services** and **Past Sundays**.'),
    ('p', 'Midweek and Special Service videos **open on Facebook**, not inside the app: tap **Watch on Facebook**. It opens in a new tab, '
          'or in the Facebook app on a phone. (Facebook usually does not let other websites play service videos that contain worship songs.) '
          'Midweek videos have no live chat and no hearts.'),
    ('p', 'Past **Sunday** services play inside the app: open the **Sunday Service** tab and pick one under **Past Sundays**. '
          'Services you have watched are marked **Watched** on that device.'),
    ('p', 'On the website, the **Midweek Service** page (/midweek) has the same videos. A free account is needed to see them.'),
]})

P.append({'toc': 'Events: finding one and registering', 'h': 'How do I register for an event?',
          'also': 'sign up for an event, join an event, event registration, magparehistro, conference, register for the conference',
          'body': [
    ('p', 'Open **Events** in the sidebar (under Church Life). It has two tabs: **Browse Events** and **My Tickets**. '
          '(Older screens call them All Events and My Registrations.) Search with "Search events, venues or cities", or filter by province and price.'),
    ('steps', [
        'Find the event and tap **Register** (or **Details**, then **Register for this Event**).',
        'Choose **Individual Registration** to register yourself. Your details are filled in from your account.',
        'Check the details: First Name, Last Name, Church Name, Church Pastor, Contact Number and Email. Pick an **Age Group** and any **Optional Extras** if the event has them. Tap **Continue**.',
        'Free event: tap **Register** and you are registered right away ("You are registered!").',
        'Paid event: tap **Continue to Payment**, send the payment, and tap **Submit Registration** (see "How do I pay for an event?").',
    ]),
    ('p', 'You cannot register when the event is full, registration is closed, it is only open to certain roles, or you are already registered. '
          'Some events say **No registration needed**: just come. If an early-bird price is running, it is applied automatically.'),
]})

P.append({'toc': 'Paying for an event', 'h': 'How do I pay for an event?',
          'also': 'event payment, pay registration fee, GCash, Maya, bank transfer, cash, proof of payment, receipt, magbayad',
          'body': [
    ('p', 'Paid events have a **Payment** step at the end of registration. Under "Send your payment to" you see the ways the organiser accepts: '
          '**Online Payment** (such as GCash or Maya), **Bank Transfer** or **Cash**.'),
    ('steps', [
        'Choose a payment channel. Its account details and a QR code appear ("Scan this QR to pay"). Use the copy buttons to copy the details.',
        'Send the payment in your bank or e-wallet app.',
        'Type the **Reference / Txn Number** and upload a **Payment Receipt**: a photo, screenshot or PDF, under 4MB.',
        'Tap **Submit Registration**. You will see "Registration submitted".',
    ]),
    ('p', 'Your registration is confirmed once an admin checks your payment. Until then your ticket says **Payment Under Review**, '
          'and your seat is kept for you. When it is verified it says **Confirmed** and your QR code unlocks.'),
    ('p', 'Paying cash: choose **Cash**. There is nothing to upload. Pay at the registration desk, and an admin marks you paid once the money is received.'),
    ('p', 'If your ticket says **Payment Required**, the event now has a fee: tap **Pay now** on the ticket, choose the payment method, and tap **Submit Payment**.'),
]})

P.append({'toc': 'Registering a group or children', 'h': 'How do I register a group, my family or my children for an event?',
          'also': 'bulk registration, group registration, register other people, register my kids, family, minors, guardian',
          'body': [
    ('p', 'Use **Register a Group** (in the event Details) or the group icon on the event card. Then choose **Bulk Registration**. '
          'Your account must be **verified** to register other people. If it is not, you can still register yourself.'),
    ('steps', [
        '**Your Details**: check your details. Under "Are You Joining Too?" keep **Yes, register me as an attendee too** ticked, or untick it to register only others.',
        '**Attendees**: for each person, fill in **Add an Attendee** (name, age group, extras) and tap **Add Attendee**. The list "People You Are Registering" shows the **Total**.',
        '**View Details**, then **Payment** if the event has a fee. Submit to finish ("N registrations submitted").',
    ]),
    ('p', 'Children: events priced by age show age groups such as Adults, 6-10 Yrs Old and Kids (5 Below), each with its price ("FREE" when it costs nothing). '
          'A child must be registered under a parent or guardian. In the dashboard, register your children with **Bulk Registration**: you are recorded as their guardian.'),
    ('p', 'Each person in a group gets their own QR code. On **My Tickets**, a menu switches whose QR code is showing.'),
]})

P.append({'toc': 'My Tickets, QR code and check-in', 'h': 'Where is my event ticket and QR code?',
          'also': 'my ticket, my registration, QR code, check in, registration status, is my registration confirmed',
          'body': [
    ('p', 'Open **Events** and choose **My Tickets**. Each registration looks like a ticket, with its QR code. Tap the QR code to enlarge it '
          '("Check-in pass"). If it will not scan, turn your screen brightness up.'),
    ('p', 'What the status on the ticket means:'),
    ('bullets', [
        '**Registered**, **Confirmed** or **Paid**: you are all set, and your QR code is showing.',
        '**Payment Under Review**: an admin is checking your payment. Your seat is kept.',
        '**Awaiting Payment**: payment has not been received yet. Please contact the church office if you are unsure what to do.',
        '**Pay Cash at the Desk**: pay at the registration desk on the day. Your QR code unlocks the moment the money is received.',
        '**Paying In Installments**: arranged with the church staff.',
        '**Payment Required**: the event now has a fee. Tap **Pay now** to keep your spot.',
    ]),
    ('p', 'On the day, show your ticket at the **check-in desk**. The staff check you in, and the ticket then shows **Checked in** with the time. '
          'For events of several days, check-in is recorded each day. After the event, a ticket with no check-in shows **Not attended**.'),
]})

P.append({'toc': 'Cancelling a registration', 'h': 'How do I cancel my event registration or get a refund?',
          'also': 'cancel registration, refund, withdraw, can\'t attend the event, hindi makakapunta, kanselahin',
          'body': [
    ('steps', [
        'Open **Events** > **My Tickets**.',
        'On the ticket, open the three-dot menu (**…**, "More actions") and choose **Request cancellation**. (For one person in a group, use their **Cancel** button.)',
        'In "Request Cancellation" you can see what you paid and what will be refunded. Add a reason if you like, then tap **Send Request**.',
    ]),
    ('p', 'Registrations are not deleted straight away. An admin reviews the request and processes any refund **within 2 working days** '
          '(weekends do not count). Your slot is released once that is settled.'),
    ('bullets', [
        'Changed your mind? While the ticket says **Cancellation requested**, tap **Withdraw request**. Your registration stays as it is.',
        'If an admin declines, the ticket shows **Cancellation declined** with their note. You can tap **Ask again**, or talk to the church office.',
        'When the cancellation goes through, the registration is cancelled and the seat goes to someone else.',
    ]),
]})

P.append({'toc': 'Accommodation at events', 'h': 'How do I get accommodation or find my room at an event?',
          'also': 'room, lodging, where do I sleep, accommodation desk, find my room, dormitory',
          'body': [
    ('p', 'When an event offers accommodation, it is an **extra** you tick when you register (under **Optional Extras**). '
          'If an event requires it, it is ticked for everyone. If the rooms are full, you are told so; untick accommodation to register without it.'),
    ('p', 'Members do not choose rooms themselves: the event staff assign them. To find your room, open the **Find your room** page at /accommodation, '
          'then type your first and last name (at least three letters) or tap your event ID card.'),
    ('bullets', [
        'If no room is assigned to you yet, please see the accommodation desk.',
        'If it says you did not avail accommodation, it was not included in your registration.',
    ]),
]})

P.append({'toc': 'Community Events and My Events', 'h': 'What are Community Events, and how do I create my own event?',
          'also': 'community events, member events, RSVP, going, maybe, my events, create an event, bible study, fellowship',
          'body': [
    ('p', '**Community Events** (under Church Life) are gatherings created by members, separate from the church\'s official Events. '
          'There is no registration, payment or ticket: you just answer **Going**, **Maybe** or **Not Going**. Your answer shows on the card '
          '("Your response"), and you can change it any time. **Responses** shows who is going.'),
    ('p', 'Creating an event: only accounts given event-creation permission by an **Admin** have a **My Events** page in their sidebar. '
          'This permission can be given to Ministry Members and Pastors, not to Church Members.'),
    ('steps', [
        'Open **My Events** and tap **+ Create Event**.',
        'Fill in **Event Type**, **Title**, **Description**, **Event Date**, **End Date** and **Location**, then tap **Create**.',
        'The event appears in Community Events straight away. On your own event you can tap **Edit** or **Delete**.',
    ]),
    ('p', 'Event types an Admin can allow: Event, Meeting, Bible Study, Prayer Meeting, Fellowship, Outreach, Workshop and Other.'),
]})

P.append({'toc': 'Announcements and birthdays', 'h': 'Where are the church announcements, and how do I greet someone on their birthday?',
          'also': 'announcements, news, updates, birthday greeting, happy birthday, kaarawan, upcoming birthdays',
          'body': [
    ('p', 'Open **Announcements** (under Church Life). Each announcement shows who posted it and the date. Pinned announcements stay at the top. '
          'Only Pastors and Admins post announcements.'),
    ('p', 'Birthdays: on someone\'s birthday, a **Happy Birthday!** block appears on Announcements. Type a private message in '
          '"Send a private birthday message to…" and tap **Send Gift**. The celebrant opens their greetings with **Open My Birthday Greetings**. '
          'Below, **Upcoming Birthdays (Next 30 Days)** lists who is celebrating soon.'),
    ('p', 'Church announcements also appear in **Chat**, on the **News** tab.'),
]})

P.append({'toc': 'Sermons', 'h': 'Where can I find the sermons?',
          'also': 'sermon notes, sermon slides, last Sunday\'s sermon, preaching, message, download sermon',
          'body': [
    ('p', 'Open **Sermons** (under Church Life). It holds the **slides and notes** from the pulpit (PowerPoint or PDF), to read again or share. '
          'Search with "Search by title, preacher or passage". On each sermon, tap **View** to open it in a new tab, or **Download** to keep a copy.'),
    ('p', 'Sermons here are slides and notes, not audio. To watch a service again, open **Live** (past Sundays play there), '
          'or the church\'s YouTube channel.'),
    ('p', 'Pastors upload the sermons.'),
]})

P.append({'toc': 'Weekly Schedule and Recordings', 'h': 'What are the Weekly Schedule and Recordings pages?',
          'also': 'schedule, who is leading worship, song leader this Sunday, songs this Sunday, recordings, audio, practice recordings',
          'body': [
    ('p', '**Weekly Schedule** is a month calendar of the Sunday worship lineups. Tap a marked day to open **Schedule Details**: '
          'the Song Leader, the backup singers, the practice time, and the **Slow Songs** and **Fast Songs** with their videos, lyrics and instructions. '
          '**Upcoming Services** lists the next ones.'),
    ('p', '**Recordings** holds the church\'s audio and video recordings. Search with "Search recordings...", filter by category, '
          'and tap **Play Audio** or **Play Video**, or **Download**. If a recording will not play, download it instead.'),
]})

P.append({'toc': 'Community Hub', 'h': 'How do I post in the Community Hub?',
          'also': 'community hub, post, share a photo, share a verse, like, react, comment, feed, newsfeed',
          'body': [
    ('p', 'The **Community Hub** (under Community) is the church family\'s feed. It is for members; Guests see it locked until the church '
          'welcomes them as members.'),
    ('steps', [
        'Type in "Share something with the community...".',
        'To add pictures, tap **Photo** (up to 10).',
        'Tap **Post**.',
    ]),
    ('p', 'To share a verse, tap **Bible Verse**, type the reference (for example John 3:16), tap **Look Up**, add **Your Reflection (optional)**, and tap **Share Verse**.'),
    ('bullets', [
        'Tap **React** to send Love, or hold it to choose **Love**, **Fire** or **Praise**.',
        'Comment in "Write a comment...". You can edit or delete your own comments.',
        'Your own post\'s **…** menu has **Edit Post** and **Delete Post**.',
        'Tap **Message** on someone\'s post to chat with them.',
        'Pinned posts stay at the top. Only Pastors can pin a post.',
    ]),
    ('p', 'To report a post that is wrong or hurtful, use **Report to Super Admin** in **Chat**.'),
]})

P.append({'toc': 'Chat: private messages', 'h': 'How do I send a private message in Chat?',
          'also': 'message someone, private message, PM, chat, direct message, text a member, mensahe',
          'body': [
    ('p', 'Open **Chat** (under Community). It has three tabs: **Chats**, **Groups** and **News**. Chat is for members, not Guests.'),
    ('steps', [
        'On **Chats**, tap a person\'s name or face, or search with "Search the church family".',
        'Type in the message box and press **Enter** to send (Shift+Enter makes a new line).',
    ]),
    ('bullets', [
        'The **+** menu adds an emoji, a Bible verse, a Community Hub post, or a poll (polls are for groups, up to 4 choices).',
        'Chat does not send photos or files. A message can be up to 2,000 characters.',
        'Hold or open a message to react, **Reply**, **Edit** your own message, or **Unsend** it for everyone.',
        'Your last message shows **Sending…**, **Delivered** or **Seen**.',
        'The three-dot menu at the top of a chat has **Mute notifications** (remembered on that device).',
        'Filter your chats with **All**, **Unread** or **Online**.',
    ]),
    ('p', 'You cannot message the Super Admin directly: use **Report to Super Admin** instead.'),
]})

P.append({'toc': 'Chat: groups, News and reporting', 'h': 'Where are my ministry groups, and how do I report something?',
          'also': 'ministry group chat, groups tab, report a member, report a message, report a problem, I need help, report to super admin',
          'body': [
    ('p', '**Groups**: Chat has one group for each ministry you serve in. People join and leave a group with the ministry list on their account. '
          'If you are not in a ministry, the Groups tab is empty until an Admin adds you to one. Only a group\'s leaders and Admins can pin messages.'),
    ('p', '**News**: the church\'s announcements. Members read them; Pastors and Admins post them.'),
    ('p', '**Report to Super Admin**: private, and only the Super Admin reads it. The person you report will not know you reported them.'),
    ('steps', [
        'Tap the **Report to Super Admin** card on Chat, the flag on a message, or the three-dot menu > **Report to Super Admin**.',
        'Pick a reason: "Someone sent me something hurtful", "A member is acting wrongly", "Something isn\'t working" or "I need help or prayer".',
        'Add anything else in "Anything else we should know?" and tap **Send report**. You get a notification when the Super Admin replies.',
    ]),
    ('p', 'You can send up to 10 reports an hour.'),
]})

P.append({'toc': 'Asking for prayer or talking to a pastor', 'h': 'How do I ask for prayer or talk to a pastor?',
          'also': 'prayer request, pray for me, panalangin, pag-ampo, counselling, I need help, message a pastor, pastoral care',
          'body': [
    ('p', 'SanctuaryHub has no separate prayer-request form. These are the ways to ask for prayer or care:'),
    ('bullets', [
        '**Message a pastor in Chat**: open **Chat**, find the pastor on **Chats** (or search their name), and write to them privately.',
        '**Report to Super Admin** in Chat, choosing the reason **"I need help or prayer"**. Only the Super Admin reads it, and you get a notification when they reply.',
        'If you are going through something heavy, Joy may offer **Talk to a Pastor** in Chat or in the live chat. The pastors are told so they can reach out to you.',
        'Come to a service: the pastors would love to pray with you in person. Service times are on the website.',
    ]),
    ('p', 'In an emergency, or if you are thinking of hurting yourself, please call the **NCMH Crisis Hotline: 1553** (Philippines) or go to the nearest hospital.'),
]})

P.append({'toc': 'Joy\'s kind-words check in Chat', 'h': 'Why did Chat stop my message? (Joy\'s kind-words check)',
          'also': 'message not sent, blocked message, let\'s keep it kind, help me say it kindly, are you okay',
          'body': [
    ('p', 'Joy reads along in Chat ("Joy checks your words before they go"). If a word could hurt someone, the message is **not sent** and only you see '
          'Joy\'s card: "Let\'s keep it kind". Tap **Help me say it kindly** for a gentler wording, or **I\'ll change it** to edit it yourself. '
          'Send stays off until the words change. The check covers English, Tagalog and Bisaya words.'),
    ('p', 'If a message sounds like you are in danger or want to die, Joy asks "are you okay?" and offers **Talk to Pastor**, **Pray with me** or '
          '**Send anyway**. The pastors are alerted so they can care for you. In the Philippines you can also call the **NCMH Crisis Hotline: 1553**.'),
    ('p', 'The same care is in the live service chat: unkind comments are not posted, and heavy ones lead to a private talk with a Pastor.'),
]})

P.append({'toc': 'Giving tithes and offerings', 'h': 'How do I give my tithes or offering in the dashboard?',
          'also': 'give tithes, offering, ikapu, ikapulo, handog, halad, GCash, Maya, bank transfer, online giving, magbigay',
          'body': [
    ('steps', [
        'In the sidebar, open **Give** > **Tithes & Offerings**.',
        'Under **For**, choose **Tithes** or **Offering**.',
        'Pick an **Amount** (₱100, ₱500, ₱1,000 or ₱5,000) or type your own in **Other amount**.',
        'Under **Send through**, choose GCash, Maya or a bank account, then tap **Continue**.',
        'Scan the QR code in your app, or send to the number shown (use **Copy**). Then tap **I have sent it**.',
        'Type the **Reference number** from your receipt. You may add a screenshot of the receipt (optional, up to 4MB). Tap **Send**.',
    ]),
    ('p', 'You will see a thank-you screen with **View receipt**, **My giving** and **Done**. Your gift is confirmed by the church treasurer, '
          'and you get an email when it is.'),
    ('p', 'You can also give during the live service, from the **Tithes & Offering** strip under the video on **Live**. '
          'If no accounts are shown, giving online is not set up yet: please ask the church office.'),
]})

P.append({'toc': 'After you give: receipts and My giving', 'h': 'Where is my giving receipt, and is my gift confirmed?',
          'also': 'receipt, giving history, my giving, gift confirmed, pending gift, tax, how much have I given',
          'body': [
    ('p', 'Open **Give** > **My giving**. It shows **Given in** this year, **Waiting to be confirmed**, and **To donation drives**, '
          'then **Your gifts**, with a year picker and a **Receipt** link on each gift.'),
    ('bullets', [
        '**Waiting**: the treasurer has not matched it with the church\'s account yet.',
        '**Confirmed**: received. You also get an email.',
        '**Failed**: the transfer did not show up in the church\'s account. Check with your bank or e-wallet, or ask the church office.',
        '**Refunded**: the money was returned.',
    ]),
    ('p', 'Each receipt has its own page with **Print or save as PDF**. Receipt numbers look like G-YYMMDD-XXXX.'),
    ('p', 'Who sees your giving: you; the church\'s Admins, who act as treasurer; the Pastors, through a report of confirmed gifts; '
          'and anyone you share a receipt link with. It is never shown to other members, and Joy does not share giving records.'),
]})

P.append({'toc': 'Donation drives', 'h': 'How do I donate to a donation drive?',
          'also': 'donate, donation drive, jar, fundraising, building fund, donasyon, appeal',
          'body': [
    ('p', 'Open **Give** > **Donations**. Each drive has a card showing how much has been given toward its goal ("₱X of ₱Y"), '
          'when it ends, **Read the story** and **Donate**. Tap **Donate** and send the gift the same way as tithes: choose the amount and '
          'the account, send it in your app, then enter the reference number.'),
    ('p', 'The jar fills only with confirmed donations, so a new gift shows once the treasurer confirms it. A drive stops taking gifts after its end date.'),
    ('p', 'Anyone can also donate without an account on the website\'s Donation page (/donation, "Help fill the jar").'),
]})

P.append({'toc': 'Bible Reader: passages and versions', 'h': 'How do I use the Bible Reader?',
          'also': 'read the Bible, Bibliya, find a verse, Bible versions, KJV, NIV, Tagalog Bible, Cebuano Bible, read aloud',
          'body': [
    ('p', 'Open **Bible Reader** (under Resources). Tap the passage button to choose a book and chapter, or type in the search box: '
          'a reference such as "John 3:16", "1 cor 13" or "psalm 23:1-4" takes you there; a word such as "love" searches the open chapter '
          'and offers **Ask Joy for verses about** it. It reopens where you left off.'),
    ('p', 'Versions with **exact text**: KJV (the default), BSB, WEB and Tagalog (Ang Dating Biblia). NIV, NKJV, AMP, CEV and Cebuano are '
          '**written by Joy\'s AI and may not be exact**; a notice says so, with **Switch to BSB**.'),
    ('bullets', [
        '**Aa** changes the text size, font, line spacing and page colour (Light, Sepia, Dark).',
        '**Listen** reads the chapter aloud (in browsers that support it).',
        'The arrows go to the previous or next chapter.',
    ]),
]})

P.append({'toc': 'Highlights, notes, bookmarks and streak', 'h': 'How do I highlight verses, take notes and keep a reading streak?',
          'also': 'highlight, bookmark, Bible notes, reading plan, streak, mark as read, life verse',
          'body': [
    ('p', 'In the **Bible Reader**, tap one or more verses to select them. The toolbar lets you:'),
    ('bullets', [
        'Highlight in Yellow, Green, Blue or Pink (or remove it).',
        '**Copy** the verses with the reference.',
        '**Bookmark** them.',
        'Write a **Note** (up to 1,000 characters) and tap **Save**.',
        '**Share** them: to the Community Hub, as your **life verse**, or as copied text.',
        '**Ask Joy** about them.',
    ]),
    ('p', 'Highlights, notes and bookmarks are saved to your account, so they follow you to any device. They show in their chapter.'),
    ('p', 'Reading streak: at the end of a chapter, tap **Mark as read**. The bar shows how many chapters of the book you have read and your **day streak**. '
          'Only **Mark as read** counts, once a day, on Philippine time.'),
]})

P.append({'toc': 'Study with Joy in the Bible Reader', 'h': 'How do I study a chapter with Joy?',
          'also': 'explain this verse, Bible study, what does this verse mean, reflection, prayer, memorise a verse',
          'body': [
    ('p', 'The **Bible Reader** has a Joy panel beside the text (on a phone, tap **Study with Joy**). It has three tabs:'),
    ('bullets', [
        '**Explain**: choose **Simple**, **Standard** or **Deep**, and English, Tagalog or Cebuano. Joy gives "In a nutshell", "Key points", '
        '"Background", "Word study" and "Cross-references". Select verses to have just those explained.',
        '**Ask**: ask a question about the chapter. Joy answers from it and points you to the verses. The conversation is not saved.',
        '**Reflect**: "Think about it", "Live it out", a prayer you can copy or share, a game to **memorise** a verse, and questions for small groups.',
    ]),
    ('p', 'Joy always reads the exact Bible text when she explains. She is an AI helper and can make mistakes, so check what she says against the Bible, '
          'and bring deeper questions to a pastor. If she is busy, wait a moment and try again.'),
]})

P.append({'toc': 'Reports: your attendance', 'h': 'What is on my Reports page?',
          'also': 'my attendance, attendance summary, absences, how many times was I absent',
          'body': [
    ('p', 'For a Church Member, **Reports** shows **Your Attendance Summary**: how many times you were marked **Present**, **Absent**, **Late** and **Excused**.'),
    ('p', 'Ministry Members, Pastors and Admins see more reports on the same page.'),
]})
