DOC = {
    'file': 'Policies',
    'title_full': 'Policies · Privacy, terms and safety on SanctuaryHub',
    'about': 'A plain summary of the privacy policy, terms and safety rules of SanctuaryHub, the online home of Joyful Sound Church International.',
    'kicker': 'JOYFUL SOUND CHURCH INTERNATIONAL',
    'title': 'Policies',
    'subtitle': 'Privacy, terms and safety on SanctuaryHub',
    'intro': [
        'A plain-language summary of how SanctuaryHub handles your information, the rules for using it, and how the church keeps people safe online. '
        'The full **Privacy Policy** (/privacy-policy) and **Terms** (/terms) are linked in the website footer, and they are what count.',
    ],
    'pages': [],
}
P = DOC['pages']

P.append({'toc': 'Information we collect', 'h': 'What information does SanctuaryHub collect?',
          'also': 'privacy, personal data, data privacy, what data do you collect, privacy policy',
          'body': [
    ('p', 'The Privacy Policy covers the website and the JSCI Ministry app. It lists:'),
    ('bullets', [
        'Your name, email, birthdate and profile photo; your password (stored scrambled, never readable), role and verification status.',
        'Your life verse and ministry, if you add them.',
        'What you post: Community Hub posts, comments and messages.',
        'How the site is used, and device and general location information. The JSCI Ministry app uses your location to check you in at church.',
    ]),
    ('p', 'It is used to run your account and the features, send notifications, personalise the experience and Joy\'s help, keep the site secure, and improve it.'),
]})

P.append({'toc': 'Who can see your information', 'h': 'Who can see my information?',
          'also': 'who can see my profile, is my data shared, sold, privacy, visible',
          'body': [
    ('bullets', [
        'Your information is **never sold**.',
        'Other verified members see your name, profile photo, role and posts, and only the day and month of your birthday.',
        'The church\'s administrators see member information to verify accounts and manage attendance and ministries.',
        'Your giving is seen only by you, the church\'s Admins (the treasurer) and the Pastors.',
        'Data is stored and processed by the services the site runs on (such as Supabase and Google), and may be disclosed if the law requires it.',
    ]),
]})

P.append({'toc': 'Signing in with Google', 'h': 'What does Google share when I sign in with Google?',
          'also': 'google sign in, google account, gmail, what does google share',
          'body': [
    ('p', 'Google shares only your **name, email address, profile picture** and an account ID. SanctuaryHub does not see your Gmail, Drive or any other Google data.'),
    ('p', 'You can disconnect SanctuaryHub from your Google account at myaccount.google.com/connections. If you do, set a password on the website first '
          '(**My Profile** > **Sign-in & security**) so you can still sign in.'),
]})

P.append({'toc': 'Security and cookies', 'h': 'How is my information kept secure? Do you use cookies?',
          'also': 'security, data security, cookies, tracking, safe',
          'body': [
    ('p', 'Passwords are scrambled (hashed), the site uses secure HTTPS connections, and access to data depends on your role.'),
    ('p', 'Cookies and browser storage keep you signed in and remember choices such as dark mode and your Bible version. There are **no tracking or advertising cookies**.'),
    ('p', 'Keep your password to yourself. The church and Joy will never ask for it, or for one-time codes or payment PINs.'),
]})

P.append({'toc': 'Children and age', 'h': 'How old do I have to be to use SanctuaryHub?',
          'also': 'age requirement, children, kids, minors, under 18, under 13, parental consent, child safety',
          'body': [
    ('p', 'You must be at least **13 years old** to create an account. People under 18 should have a parent\'s or guardian\'s consent. '
          'Information found to come from a child under 13 is deleted.'),
    ('p', 'Children can still come to events: a parent or guardian registers them, and each child is registered under that guardian.'),
]})

P.append({'toc': 'Your rights', 'h': 'Can I see, correct or delete my information?',
          'also': 'delete my account, remove my data, correct my information, data rights, close account',
          'body': [
    ('bullets', [
        '**See and correct** most of your details yourself in **My Profile** > **About me**. Your email, role and status are changed by the church office.',
        '**Delete your account**: there is no delete button. Ask the church office, using the contact on the Privacy Policy page.',
        'You can also ask for a copy of your data, or withdraw your consent.',
    ]),
    ('p', 'The Privacy Policy also explains how long data is kept and how changes to the policy are announced.'),
]})

P.append({'toc': 'Joy and AI features', 'h': 'What happens to what I tell Joy?',
          'also': 'AI privacy, does Joy remember, chat history, is Joy recording, AI data, training',
          'body': [
    ('bullets', [
        'Your questions are not used to train AI models.',
        'Joy does not keep your conversations. In the dashboard the conversation follows you between pages until you sign out.',
        'Questions Joy could not answer are kept **without your name**, so the church can teach her the answer. Questions are counted, without words or names.',
        'Joy keeps notes about you only if the church has turned that on **and** you ask her to remember something. She never keeps passwords, money details or prayer requests, and you can make her forget.',
        'In the dashboard Joy knows your role, your lineups and your event registrations, to answer about you. She never shares them with anyone else.',
    ]),
    ('p', 'Joy is an AI helper, not a replacement for prayer or a pastor\'s counsel, and she can make mistakes.'),
]})

P.append({'toc': 'Rules for using SanctuaryHub', 'h': 'What are the rules for using SanctuaryHub?',
          'also': 'terms and conditions, terms of service, rules, user conduct, community guidelines, what is not allowed',
          'body': [
    ('p', 'By using SanctuaryHub you agree to the Terms. In short:'),
    ('bullets', [
        'Treat everyone with respect. No offensive, hurtful or inappropriate content.',
        'Do not use the site for anything unlawful, and never use someone else\'s account.',
        'Accounts are reviewed and verified by the church office.',
        'Follow the guidance of the church leadership.',
        'Accounts that break the rules can be deactivated.',
    ]),
]})

P.append({'toc': 'Safety in Chat and the live chat', 'h': 'How does the church keep Chat and the live chat safe?',
          'also': 'online safety, bullying, harassment, report abuse, hurtful message, kind words, safe space',
          'body': [
    ('bullets', [
        'Joy checks messages in Chat and the live service chat. Hurtful words are not sent; Joy helps you say it kindly.',
        'Anyone can **Report to Super Admin** in Chat, privately. The person reported is not told who reported them.',
        'If someone writes that they are in danger or want to die, Joy checks on them and the pastors are alerted so they can care for them.',
        'Chat is only for members; Guests and visitors cannot message members.',
    ]),
    ('p', 'In an emergency in the Philippines, call the **NCMH Crisis Hotline: 1553**.'),
]})
