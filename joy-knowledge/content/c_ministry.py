DOC = {
    'file': 'How to use SanctuaryHub · Ministry',
    'title_full': 'How to use SanctuaryHub · Ministry',
    'about': 'Step-by-step help for Ministry Members: lineups, excuses, substitutes, swaps, meetings, lyrics and the JSCI Ministry app.',
    'kicker': 'SANCTUARYHUB GUIDE · FOR MINISTRY MEMBERS',
    'title': 'How to use SanctuaryHub',
    'subtitle': 'Ministry',
    'intro': [
        'This guide is for Ministry Members of Joyful Sound Church International: the singers, musicians and dancers of Praise & Worship, '
        'the Media team and the Ushers. It explains the ministry pages of the SanctuaryHub website and the JSCI Ministry app: '
        'lineups, songs, excuses, substitutes, swaps, meetings, lyrics and check-in. Everything in the Members guide works for you too.',
        'Words in bold are the exact names of pages and buttons on the screen.',
    ],
    'pages': [],
}
P = DOC['pages']

P.append({'toc': 'Ministries and positions', 'h': 'What ministries and positions are there?',
          'also': 'ministry roles, PAW, praise and worship team, singer, musician, dancer, media, usher, positions, sub role',
          'body': [
    ('p', 'A **Ministry Member** serves in Praise & Worship (PAW), Media or the Ushers. An Admin sets where you serve and your positions in User Management:'),
    ('bullets', [
        '**Singer (PAW)**: Song Leader and/or Backup Singer.',
        '**Musician (PAW)**: Instrumentalist, plus Music Director, Keyboard, Bass, Drummer or Guitarist.',
        '**Dancer (PAW)**: Head Dancer, or a regular dancer.',
        '**Media**: Media Head, Lyrics, Media Live, Graphics, Technical or Social Media.',
        '**Usher**: Head Usher, or a regular usher.',
    ]),
    ('p', '**Schedule Plotter** is not a ministry but an extra duty: the plotter plans each month\'s lineup (who leads and who sings backup each Sunday) '
          'and approves excuses, substitutes and swaps in the app.'),
    ('p', 'Your ministries and positions are shown in **My Profile** > **My ministry**. To change them, ask your ministry head or the church office.'),
]})

P.append({'toc': 'What each position unlocks', 'h': 'What can my position do? (Song Leader, heads, Media, Head Usher)',
          'also': 'permissions, song leader rights, head usher, media head, music director, team leader, what can I access',
          'body': [
    ('bullets', [
        '**Praise & Worship** and **Song Playlist** pages: everyone in the PAW or Media ministry (and Pastors and Admins). Ushers do not see these two pages.',
        '**Team heads** (Song Leaders, Music Director, Head Dancer, Media Head, Head Usher) can schedule **Ministry Meetings** and see ministry reports.',
        '**Song Leader**: the **Assign Lineup** page, to add the songs and practice time for the Sundays you lead, and to record practice songs.',
        '**Schedule Plotter**: the **Monthly Planner** in Assign Lineup, and the approvals in the JSCI Ministry app.',
        '**Media team** (any Media position): the **Lyrics** tab in Praise & Worship, and writing lyrics in the app.',
        '**Head Usher**: the **First-time Visitors** page, to welcome people who used "Plan Your First Visit".',
    ]),
    ('p', 'A Ministry Member\'s sidebar has **Home**, **Live** and **Weekly Schedule** at the top, then **My Ministry**: Praise & Worship, Assign Lineup, '
          'Song Playlist, Ministry Meetings, Recordings and First-time Visitors. Each one shows only if your position allows it.'),
]})

P.append({'toc': 'Weekly Schedule', 'h': 'How do I see when I serve and who is on the lineup?',
          'also': 'when do I serve next, my schedule, lineup this Sunday, who is song leader, weekly schedule, calendar',
          'body': [
    ('p', 'Open **Weekly Schedule** (pinned at the top of your sidebar). The month calendar marks each **Service lineup** and each **Meeting you\'re going to**. '
          'Tap a date or an **Upcoming Services** card to see the Song Leader, backup singers, practice date and time, and the slow and fast songs.'),
    ('p', 'When someone is covering, the card shows **Song Leader (Substitute):** with the original name greyed out. **Your Meetings** cards link to Ministry Meetings.'),
    ('p', 'In **Praise & Worship** > **My Schedule**, backup singers, musicians and dancers see the Sundays they are assigned. Song Leaders see theirs in **Assign Lineup**. '
          'You can also ask Joy "When do I serve next?": she can see your next lineups.'),
]})

P.append({'toc': 'The Praise & Worship page', 'h': 'What is on the Praise & Worship page?',
          'also': 'PAW page, lineup songs, view lyrics, songs for Sunday, open sub requests, I\'ll sub',
          'body': [
    ('p', '**Praise & Worship** has these tabs: **Schedule Lineups**, **My Schedule**, **Notifications**, **Practice**, and **Lyrics** (Media team only).'),
    ('bullets', [
        '**Schedule Lineups**: the coming lineups. Tap **View Details** to see the Slow Songs and Fast Songs, play them, and tap **View Lyrics**.',
        '**My Schedule**: your assigned Sundays, where you file an excuse or ask for a substitute.',
        '**Practice**: the practice recordings for each Sunday.',
        '**Lyrics**: where the Media team prepares lyrics.',
    ]),
    ('p', 'When a teammate with your position needs someone to cover, an **Open Sub Requests** banner says "A fellow … needs a substitute. Can you help?". '
          'Tap **I\'ll Sub!** to take their place. The lineup changes automatically and they are told a substitute was found.'),
]})

P.append({'toc': 'Filing an excuse (website)', 'h': 'How do I file an excuse because I can\'t serve on a Sunday?',
          'also': 'excuse, absent, can\'t make it, hindi makakapunta, dili makaadto, leave, file an excuse',
          'body': [
    ('steps', [
        'Open **Praise & Worship** > **My Schedule**. (Song Leaders: **Assign Lineup** > **Create Lineup**, and tap a free date.)',
        'Tap a **future Sunday** on the calendar and choose **File an Excuse** ("Let admin know you can\'t make it").',
        'Type the **Reason for excuse** and tap **Submit Excuse**.',
    ]),
    ('p', 'You see "Excuse submitted! Waiting for admin approval." The calendar marks it **Excuse Pending**, then **Excuse Approved** once it is approved. '
          'A pending excuse can be cancelled. You can file only one excuse per date and part.'),
    ('p', 'In the JSCI Ministry app: **Requests** > **File an Excuse**, pick any date from today up to a year ahead, choose the part, write a reason '
          '(up to 500 characters) and tap **Send Excuse**. The Schedule Plotter reviews it, and you see the answer under **Requests**.'),
    ('p', 'If you are already on the lineup for that day, also ask for a substitute so your part is covered.'),
]})

P.append({'toc': 'Asking for a substitute', 'h': 'How do I ask for a substitute, and how does a sub request work?',
          'also': 'substitute, sub request, request sub, someone to cover, replacement, palit, ilisan',
          'body': [
    ('p', 'Website: in **Praise & Worship** > **My Schedule**, tap a Sunday you are assigned and choose **Request Substitute** (or tap **Request Sub** on the card). '
          'Type the reason and tap **Submit Request**. App: **Requests** > **Ask for a Sub**, pick the lineup and part, write a reason, and tap **Ask for a Substitute**.'),
    ('p', 'How it goes:'),
    ('steps', [
        '**Waiting for approval**: the Schedule Plotter or an Admin reviews it.',
        '**Open to teammates**: once approved, everyone with your position is told a sub is needed.',
        '**Covered**: a teammate taps **I\'ll Sub!** (website) or **I\'ll cover** (app). The lineup changes automatically and you get "Substitute Found!".',
    ]),
    ('p', 'Afterwards you can thank them (**Send Thank You**, or **Thank** in the app). You can take a request back while it is waiting or open. '
          'Substitute requests are only for dates you are on the lineup. If a substitute Song Leader takes over, they now prepare the songs for that date.'),
]})

P.append({'toc': 'Swapping a schedule (app)', 'h': 'How do I swap my Sunday with a teammate?',
          'also': 'swap schedule, trade dates, exchange schedule, palit schedule, ilis schedule',
          'body': [
    ('p', 'Swaps are made in the **JSCI Ministry app**:'),
    ('steps', [
        'Open **Requests** > **Swap Schedule** ("Trade dates").',
        'Pick **the date you give away**.',
        'Under **Swap with**, pick a teammate. The list shows teammates with the same part on another date in the next 120 days.',
        'Check the preview ("You take … / … takes …"), add a message if you like, and tap **Send Swap Request**.',
    ]),
    ('p', 'Your teammate gets the request and taps **Accept** or **Decline**. If they accept, the Schedule Plotter approves it, and both lineups change ("Swap Approved!"). '
          'Statuses: Waiting for the partner, Pending Approval, then Approved, Rejected, Declined or Cancelled.'),
    ('p', 'If nobody is listed ("Nobody to swap with"), ask for a substitute instead.'),
]})

P.append({'toc': 'Song Leader: adding songs', 'h': 'I am the Song Leader. How do I add the songs and practice time?',
          'also': 'song leader, add songs, lineup songs, create lineup, practice schedule, slow songs, fast songs',
          'body': [
    ('steps', [
        'Open **Assign Lineup** > **Create Lineup**. Tap your assigned date on the calendar ("Your Assigned Dates" also lists them).',
        'Under **Practice Schedule**, set the practice **Date** and **Time**.',
        'Under **Slow Songs** and **Fast Songs**, fill in each song: the title, and if you like **Find on Spotify**, a YouTube link and instructions.',
        'Use **Add Slow Song** or **Add Fast Song** for more, up to 5 of each.',
        'Tap **Submit Songs** (or **Update Songs** to change them).',
    ]),
    ('p', 'The Media team prepares the lyrics. **Scan with AI** checks a song for explicit content. **My Lineups** lists your lineups, and **Excuse History** your past excuses and substitutions.'),
    ('p', 'In the app, open your lineup and tap **Add Songs** or **Edit Songs**, then **Save Songs**. If a substitute Song Leader has taken your date, you can no longer edit its songs.'),
]})

P.append({'toc': 'Schedule Plotter: Monthly Planner', 'h': 'I am the Schedule Plotter. How do I plan the month\'s lineup?',
          'also': 'monthly planner, plot the lineup, schedule plotter, assign song leader, assign backup singers, plan Sundays',
          'body': [
    ('steps', [
        'Open **Assign Lineup** > **Monthly Planner**. Each Sunday of the month is a row; use the arrows or **This month** to move between months.',
        'Open a Sunday and pick the **Song Leader** (one), the **Backup Singers**, the **Musicians** by instrument, and the **Dancers**. The choices are the people holding those positions.',
        'Tap **Save Lineup** (or **Save All** for several Sundays at once).',
    ]),
    ('p', 'Rules: one person, one part. People who are excused, already in a part, or substituting are locked, and tags such as "Excused" or "2×" (Sundays this month) help you spread the work. '
          'Need another day? Use **Add date** under "Special service on another day?".'),
    ('p', 'Plotting picks people only; the Song Leader adds the songs. A new Song Leader is notified. An approved excuse does not change a saved lineup by itself: '
          'the planner marks that person Excused, so untick them and pick someone else.'),
    ('p', 'Approvals: in the JSCI Ministry app, the **Approvals** tab has the excuses, substitute requests and swaps waiting for you, with **Approve** and **Reject**.'),
]})

P.append({'toc': 'Practice recordings and Recordings', 'h': 'Where are the practice recordings, and how do I record one?',
          'also': 'practice recordings, record practice, audio, recordings page, upload recording',
          'body': [
    ('p', '**Praise & Worship** > **Practice** holds the practice recordings for each Sunday. The Admin, that Sunday\'s Song Leader, and the people the Song Leader allows '
          'can tap **Record** (Fast Song or Slow Song), then **Save** or **Discard**. A recording can be deleted by the Admin or the person who made it.'),
    ('p', 'In the app, anyone on the lineup can add a practice recording (up to 4.4 MB).'),
    ('p', 'The **Recordings** page holds the church\'s audio and video recordings, with search, categories (Worship, Sermon, Practice, Event, Meeting, Other), '
          '**Play Audio**, **Play Video** and **Download**. Song Leaders and Admins add recordings there with **Upload File** or **Record Audio**.'),
]})

P.append({'toc': 'Media team: lyrics', 'h': 'I am on the Media team. How do I prepare the lyrics?',
          'also': 'lyrics, media team, create lyrics, song lyrics, songs needing lyrics, multimedia',
          'body': [
    ('steps', [
        'Open **Praise & Worship** > **Lyrics**. **Songs Needing Lyrics** lists the lineup songs without lyrics.',
        'Tap **Create Lyrics**. Paste a YouTube link and tap **AI Auto-Fill**, or type the **Song Title**, **Artist** and **Language**.',
        'Paste the lyrics and tap **AI Format into Sections**, or use **Add Section** to build verses and choruses yourself.',
        'Tap **Save to Library** (or **Update Lyrics**). Use **Link to Schedule** to attach them to a lineup.',
    ]),
    ('p', 'Lyrics in the library are shown first when the team taps **View Lyrics** on a lineup. In the JSCI Ministry app, only the Media team can write lyrics.'),
]})

P.append({'toc': 'Song Playlist', 'h': 'What is the Song Playlist?',
          'also': 'song playlist, our songs, spotify, listen to songs, music player',
          'body': [
    ('p', '**Song Playlist** has two tabs. **Our Songs** is a player of the church\'s songs, grouped by artist, with shuffle. '
          '**Spotify** is the church\'s shared song list, played in Spotify\'s player.'),
    ('p', 'Admins add artists and songs (audio files up to 50 MB) and Spotify songs. Leaving the page stops the music.'),
]})

P.append({'toc': 'Ministry Meetings: answering', 'h': 'How do I answer a ministry meeting invitation?',
          'also': 'ministry meeting, RSVP, going, maybe, can\'t go, meeting schedule, add to calendar',
          'body': [
    ('p', 'Open **Ministry Meetings**. Its tabs are **Upcoming**, **My schedule** and **Past**. You see the meetings for your ministries, and you get a notification '
          '"New meeting: …" when one is scheduled.'),
    ('bullets', [
        'Answer **Going**, **Maybe** or **Can\'t go** on the meeting card.',
        'Tap **See who\'s coming** to see who is going.',
        'Add it to your calendar with **Google Calendar** or **Apple / Outlook**; it reminds you an hour before.',
        'If the time or place changes, or the meeting is cancelled, people who are coming are told.',
    ]),
]})

P.append({'toc': 'Ministry Meetings: scheduling', 'h': 'How do I schedule a ministry meeting?',
          'also': 'schedule a meeting, create meeting, call a meeting, team meeting, notify members',
          'body': [
    ('p', 'Team heads (Song Leaders, Music Director, Head Dancer, Media Head, Head Usher), Pastors and Admins can schedule meetings.'),
    ('steps', [
        'In **Ministry Meetings**, tap **Schedule a meeting**.',
        'Fill in **What is it about?**, the **Date** and **Time**, **Where** (for example Church sanctuary or Online (Google Meet)), '
        'and **Who is invited?** (pick ministries, or **All ministries**). Add an agenda if you like.',
        'Tap **Schedule & notify**. Everyone invited gets a notification.',
    ]),
    ('p', 'The three-dot menu (**…**) on your meeting lets you **Edit details**, remind the people who have not answered (once every few hours), **Mark as done**, '
          '**Cancel meeting** or **Put it back on**. Only the person who set it, or an Admin, can **Remove for good**.'),
]})

P.append({'toc': 'The JSCI Ministry app: getting it', 'h': 'How do I get the JSCI Ministry app?',
          'also': 'ministry app, mobile app, APK, download app, install, android, iphone, ministrysystem',
          'body': [
    ('p', '**JSCI Ministry** is the ministry team app: your lineups, songs, lyrics, practice recordings, excuses, substitutes, swaps, GPS check-in and team group chats. '
          'Get it from the **Ministry App** page of the website (/ministrymobileapp).'),
    ('bullets', [
        '**Android** (7.0 or newer): tap **Download for Android**, open the downloaded file, allow "Install unknown apps", then sign in.',
        '**iPhone**: open the app\'s web version (/ministrysystem) in Safari, tap Share, then **Add to Home Screen**.',
        'Sign in with the **same email and password** as the website.',
    ]),
    ('p', 'Only verified Ministry Members can sign in. If you signed up with Google, first set a password on the website: **My Profile** > **Sign-in & security** > **Set a password**.'),
    ('p', 'Sign-in messages: "Not registered to a ministry" means you need the Ministry Member role (ask an Admin); "not verified yet" means wait for an Admin.'),
]})

P.append({'toc': 'The app: Requests and check-in', 'h': 'How do I use Requests and check in with the JSCI Ministry app?',
          'also': 'requests tab, check in, attendance, GPS, waiting for you, my requests, app tabs',
          'body': [
    ('p', 'The app has five tabs: **Home**, **Requests**, **Chat**, **Attendance** and **Profile**.'),
    ('p', '**Requests** shows "Waiting for you" (swaps a teammate asked you to accept) and **My requests** (Active and History), with words such as '
          '"Waiting for approval", "Open to teammates", "Covered by …" and "Swapped". **Take back** cancels a request.'),
    ('p', '**Check-in**: on a Sunday service or practice day, tap **Check In** while you are **at the church (within about 30 metres)**. It records you as Present. '
          'If it says you are too far, move closer and try again; you can check in once a day.'),
    ('p', '**Chat** has the team group chats (Singers, Musicians, Dancers, Media, Ushers, PAW Team and all Ministry Members). '
          'The Schedule Plotter also sees **Lineups** and **Approvals** from the Home screen.'),
]})

P.append({'toc': 'Head Usher: First-time Visitors', 'h': 'I am the Head Usher. How do I welcome first-time visitors?',
          'also': 'first-time visitors, plan your first visit, saved a seat, visitor follow up, usher, guests coming',
          'body': [
    ('p', 'When someone uses **Plan Your First Visit** on the website, the Head Usher and the church office get a notification '
          '("A first-time visitor is coming" or "A question from a visitor"). Open **First-time Visitors**.'),
    ('steps', [
        '**Coming soon** shows who saved a seat at each upcoming service, with the number of guests and children.',
        'On the **New** tab, contact the visitor with **Email**, **Call** or **Text** (or **Copy** their contact).',
        'Set the status to **Contacted**, and add a note for the team (for example "called, coming with 2 kids"), then **Save**.',
        'After they visit, set **Welcomed**. Use **Closed** for spam or dead ends.',
    ]),
    ('p', 'Tabs: New, Contacted, Welcomed and All. Each card shows who updated it last. Visitors are not contacted automatically: the team reaches out.'),
]})
