// The 40 church services people can book, in 7 groups (ISOM added 2026-12-05): what each costs,
// who may book it, where it happens and the questions its form asks.
// Made from the "Services & forms" pages of the panel-revisions design
// (prices from the church's price list). Edit freely: lib/churchServices
// reads it.
//
//   price    range: a suggested range, the pastor sets the amount
//            love:  a love offering (give as you wish; max is only a suggestion)
//            free:  nothing to pay
//   access   all: guests and members · members: church members · staff: staff only
//   venues   church: may be held at the church · venue: at a place the requester names
//   minutes  how long the pastor's calendar holds for it

export const SERVICE_CATEGORIES = [
  {
    "key": "wedding",
    "name": "Wedding & Marriage",
    "note": "",
    "services": [
      {
        "slug": "wedding-ceremony",
        "name": "Wedding Ceremony",
        "desc": "A Christian wedding led by one of our pastors, at the church or at your own venue.",
        "where": "Church or your venue",
        "who": "Members and guests",
        "docs": "Marriage license, PSA birth certificates of both, CENOMAR",
        "note": "Only a pastor who may solemnize marriages is assigned.",
        "price": "range",
        "prices": [
          {
            "label": "At the church",
            "min": 8000,
            "max": 15000
          },
          {
            "label": "At your venue",
            "min": 5000,
            "max": 10000
          }
        ],
        "access": "all",
        "accessNote": "Counseling done first",
        "minutes": 90,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "groom-s-full-name-and-birth-date",
            "label": "Groom's full name and birth date",
            "required": true,
            "kind": "text"
          },
          {
            "key": "bride-s-full-name-and-birth-date",
            "label": "Bride's full name and birth date",
            "required": true,
            "kind": "text"
          },
          {
            "key": "church-of-each-jsci-other-church-none",
            "label": "Church of each",
            "required": true,
            "kind": "choice",
            "options": [
              "JSCI",
              "Other church",
              "None"
            ]
          },
          {
            "key": "reception-venue",
            "label": "Reception venue",
            "required": false,
            "kind": "text"
          },
          {
            "key": "marriage-license-status",
            "label": "Marriage license status",
            "required": true,
            "kind": "choice",
            "options": [
              "Released",
              "Applied",
              "Not yet"
            ]
          },
          {
            "key": "pre-marital-counseling",
            "label": "Pre-marital counseling",
            "required": true,
            "kind": "choice",
            "options": [
              "Done",
              "Booked",
              "Not yet"
            ]
          },
          {
            "key": "entourage-size",
            "label": "Entourage size",
            "required": false,
            "kind": "number"
          },
          {
            "key": "song-leader-or-worship-team",
            "label": "Song leader or worship team",
            "required": false,
            "kind": "choice",
            "options": [
              "Song leader only",
              "Worship team",
              "Neither"
            ]
          }
        ]
      },
      {
        "slug": "marriage-renewal-renewal-of-vows",
        "name": "Marriage Renewal / Renewal of Vows",
        "desc": "Renew your vows before God, with your family and friends around you.",
        "where": "Church or your venue",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 1500,
            "max": 3000
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "couple-s-full-names",
            "label": "Couple's full names",
            "required": true,
            "kind": "text"
          },
          {
            "key": "wedding-date-and-years-married",
            "label": "Wedding date and years married",
            "required": true,
            "kind": "text"
          },
          {
            "key": "writing-your-own-vows",
            "label": "Writing your own vows?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          },
          {
            "key": "children-or-family-taking-part",
            "label": "Children or family taking part?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          },
          {
            "key": "fellowship-meal-after",
            "label": "Fellowship meal after?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          }
        ]
      },
      {
        "slug": "engagement-prayer-and-blessing",
        "name": "Engagement Prayer and Blessing",
        "desc": "A pastor prays over the engaged couple and both families.",
        "where": "Church or home",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "couple-s-full-names",
            "label": "Couple's full names",
            "required": true,
            "kind": "text"
          },
          {
            "key": "planned-wedding-date",
            "label": "Planned wedding date",
            "required": false,
            "kind": "date"
          },
          {
            "key": "both-families-attending",
            "label": "Both families attending?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          },
          {
            "key": "hosted-by",
            "label": "Hosted by",
            "required": true,
            "kind": "choice",
            "options": [
              "Groom's family",
              "Bride's family",
              "Church"
            ]
          }
        ]
      },
      {
        "slug": "pre-marital-counseling",
        "name": "Pre-Marital Counseling",
        "desc": "Sessions with a pastor that prepare an engaged couple for marriage.",
        "where": "Church or online",
        "who": "Engaged couples",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 3000,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "Engaged couples",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "both-partners-names-and-mobile-numbers",
            "label": "Both partners' names and mobile numbers",
            "required": true,
            "kind": "text",
            "placeholder": "Names and mobile numbers"
          },
          {
            "key": "planned-wedding-date",
            "label": "Planned wedding date",
            "required": true,
            "kind": "date"
          },
          {
            "key": "preferred-schedule",
            "label": "Preferred schedule",
            "required": true,
            "kind": "choice",
            "options": [
              "Weekday evening",
              "Saturday"
            ]
          },
          {
            "key": "session-mode",
            "label": "Session mode",
            "required": true,
            "kind": "choice",
            "options": [
              "At church",
              "Online"
            ]
          },
          {
            "key": "has-either-been-married-before",
            "label": "Has either been married before?",
            "required": false,
            "hint": "Only the pastor sees this.",
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          },
          {
            "key": "topics-you-would-like-to-cover",
            "label": "Topics you would like to cover",
            "required": false,
            "kind": "textarea"
          }
        ]
      }
    ]
  },
  {
    "key": "family",
    "name": "Child & Family",
    "note": "",
    "services": [
      {
        "slug": "baby-child-dedication",
        "name": "Baby / Child Dedication",
        "desc": "Parents dedicate their child to the Lord.",
        "where": "At church, during worship",
        "who": "Members and guests",
        "docs": "Child's birth certificate (optional, for the spelling on the certificate)",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "child-s-full-name",
            "label": "Child's full name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "birth-date-and-sex",
            "label": "Birth date and sex",
            "required": true,
            "kind": "text"
          },
          {
            "key": "father-s-and-mother-s-full-names",
            "label": "Father's and mother's full names",
            "required": true,
            "kind": "text"
          },
          {
            "key": "parents-church",
            "label": "Parents' church",
            "required": true,
            "kind": "choice",
            "options": [
              "JSCI",
              "Other church",
              "None"
            ]
          },
          {
            "key": "sponsors",
            "label": "Sponsors",
            "required": false,
            "kind": "textarea"
          },
          {
            "key": "preferred-sunday",
            "label": "Preferred Sunday",
            "required": true,
            "kind": "date",
            "hint": "A Sunday, please."
          }
        ]
      },
      {
        "slug": "family-dedication-and-prayer",
        "name": "Family Dedication and Prayer",
        "desc": "Prayer over the whole household.",
        "where": "Church or home",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 500,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "family-name",
            "label": "Family name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "members-to-pray-for-name-age",
            "label": "Members to pray for (name, age)",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "prayer-focus",
            "label": "Prayer focus",
            "required": true,
            "kind": "choice",
            "options": [
              "New beginning",
              "Healing",
              "Unity",
              "Other"
            ]
          },
          {
            "key": "prayer-requests",
            "label": "Prayer requests",
            "required": false,
            "hint": "Only the pastor sees this.",
            "kind": "textarea"
          }
        ]
      },
      {
        "slug": "house-dedication-house-blessing",
        "name": "House Dedication / House Blessing",
        "desc": "Dedicating a new home to God.",
        "where": "At your home",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 1000,
            "max": 3000
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": false,
          "venue": true
        },
        "fields": [
          {
            "key": "kind-of-home",
            "label": "Kind of home",
            "required": true,
            "kind": "choice",
            "options": [
              "House",
              "Condo",
              "Apartment",
              "Other"
            ]
          },
          {
            "key": "owners-or-occupants",
            "label": "Owners or occupants",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "move-in-date",
            "label": "Move-in date",
            "required": false,
            "kind": "date"
          },
          {
            "key": "areas-to-pray-over",
            "label": "Areas to pray over",
            "required": false,
            "kind": "choice",
            "options": [
              "Whole house",
              "Some rooms"
            ]
          },
          {
            "key": "fellowship-meal-after",
            "label": "Fellowship meal after?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          }
        ]
      },
      {
        "slug": "family-thanksgiving-service",
        "name": "Family Thanksgiving Service",
        "desc": "Giving thanks to God together as a family.",
        "where": "Church or home",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "family-name",
            "label": "Family name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "reason-for-thanksgiving",
            "label": "Reason for thanksgiving",
            "required": true,
            "kind": "choice",
            "options": [
              "Answered prayer",
              "Healing",
              "Provision",
              "Reunion",
              "Other"
            ]
          },
          {
            "key": "program-wanted",
            "label": "Program wanted",
            "required": true,
            "kind": "choice",
            "options": [
              "Prayer only",
              "Short worship and message",
              "Full service"
            ]
          },
          {
            "key": "testimony-from-the-family",
            "label": "Testimony from the family?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          }
        ]
      },
      {
        "slug": "anniversary-blessing",
        "name": "Anniversary Blessing",
        "desc": "Prayer and blessing for a couple's anniversary.",
        "where": "Church or home",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 500,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "couple-s-full-names",
            "label": "Couple's full names",
            "required": true,
            "kind": "text"
          },
          {
            "key": "wedding-date-and-anniversary-year",
            "label": "Wedding date and anniversary year",
            "required": true,
            "kind": "text"
          },
          {
            "key": "include-a-renewal-of-vows",
            "label": "Include a renewal of vows?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          },
          {
            "key": "program-wanted",
            "label": "Program wanted",
            "required": false,
            "kind": "choice",
            "options": [
              "Prayer only",
              "Short worship and message",
              "Full service"
            ]
          }
        ]
      }
    ]
  },
  {
    "key": "spiritual",
    "name": "Spiritual Services",
    "note": "",
    "services": [
      {
        "slug": "water-baptism",
        "name": "Water Baptism",
        "desc": "For those who have received Christ as Lord and Savior.",
        "where": "At church, on baptism dates",
        "who": "Believers",
        "docs": "Parent or guardian consent if under 18",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "Believers · baptism class first",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "candidate-s-full-name-and-birth-date",
            "label": "Candidate's full name and birth date",
            "required": true,
            "kind": "text"
          },
          {
            "key": "when-you-received-christ",
            "label": "When you received Christ",
            "required": true,
            "kind": "date"
          },
          {
            "key": "short-testimony",
            "label": "Short testimony",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "baptism-class",
            "label": "Baptism class",
            "required": true,
            "kind": "choice",
            "options": [
              "Done",
              "Enrolled",
              "Not yet"
            ]
          },
          {
            "key": "preferred-baptism-date",
            "label": "Preferred baptism date",
            "required": true,
            "kind": "text"
          },
          {
            "key": "parent-or-guardian-if-under-18",
            "label": "Parent or guardian, if under 18",
            "required": false,
            "kind": "text",
            "placeholder": "Names and mobile numbers"
          }
        ]
      },
      {
        "slug": "special-prayer-and-anointing",
        "name": "Special Prayer and Anointing",
        "desc": "Prayer and anointing for the sick or troubled.",
        "where": "Church, home or hospital",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 500,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "who-needs-prayer",
            "label": "Who needs prayer",
            "required": true,
            "kind": "choice",
            "options": [
              "Me",
              "Someone else"
            ]
          },
          {
            "key": "prayer-concern",
            "label": "Prayer concern",
            "required": true,
            "kind": "choice",
            "options": [
              "Healing",
              "Strength",
              "Protection",
              "Other"
            ]
          },
          {
            "key": "details",
            "label": "Details",
            "required": false,
            "hint": "Only the pastor sees this.",
            "kind": "textarea"
          },
          {
            "key": "location",
            "label": "Location",
            "required": true,
            "kind": "choice",
            "options": [
              "Church",
              "Home",
              "Hospital"
            ]
          },
          {
            "key": "hospital-name-room-and-visiting-hours",
            "label": "Hospital name, room and visiting hours",
            "required": false,
            "kind": "text"
          },
          {
            "key": "urgent",
            "label": "Urgent?",
            "required": false,
            "hint": "The church office will call you about this.",
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          }
        ]
      },
      {
        "slug": "pastoral-counseling",
        "name": "Pastoral Counseling",
        "desc": "Private time with a pastor, alone or as a family.",
        "where": "Church, online or home",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 500,
            "per": "per session"
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "who-will-attend",
            "label": "Who will attend",
            "required": true,
            "kind": "choice",
            "options": [
              "Just me",
              "Couple",
              "Family"
            ]
          },
          {
            "key": "topic",
            "label": "Topic",
            "required": true,
            "kind": "choice",
            "options": [
              "Marriage",
              "Family",
              "Grief",
              "Faith",
              "Personal",
              "Other"
            ]
          },
          {
            "key": "session-mode",
            "label": "Session mode",
            "required": true,
            "kind": "choice",
            "options": [
              "At church",
              "Online",
              "Home visit"
            ]
          },
          {
            "key": "prefer-a-pastor-of-the-same-gender",
            "label": "Prefer a pastor of the same gender?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          },
          {
            "key": "first-session-or-follow-up",
            "label": "First session or follow-up?",
            "required": true,
            "kind": "choice",
            "options": [
              "First session",
              "Follow-up"
            ]
          },
          {
            "key": "what-would-you-like-to-talk-about",
            "label": "What would you like to talk about?",
            "required": false,
            "hint": "Only the pastor sees this.",
            "kind": "textarea"
          }
        ]
      },
      {
        "slug": "thanksgiving-service",
        "name": "Thanksgiving Service",
        "desc": "Thanking God for answered prayer.",
        "where": "Church or your venue",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "celebrant-or-family",
            "label": "Celebrant or family",
            "required": true,
            "kind": "text"
          },
          {
            "key": "reason-for-thanksgiving",
            "label": "Reason for thanksgiving",
            "required": true,
            "kind": "choice",
            "options": [
              "Answered prayer",
              "Healing",
              "Provision",
              "Other"
            ]
          },
          {
            "key": "program-wanted",
            "label": "Program wanted",
            "required": true,
            "kind": "choice",
            "options": [
              "Prayer only",
              "Short worship and message",
              "Full service"
            ]
          },
          {
            "key": "testimony-to-share",
            "label": "Testimony to share?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          }
        ]
      },
      {
        "slug": "spiritual-dedication",
        "name": "Spiritual Dedication",
        "desc": "Dedicating a life or a new season to God.",
        "where": "At church",
        "who": "Members",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 500,
            "per": ""
          }
        ],
        "access": "members",
        "accessNote": "A member's commitment",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "person-or-people-dedicating",
            "label": "Person or people dedicating",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "what-is-being-dedicated",
            "label": "What is being dedicated",
            "required": true,
            "kind": "choice",
            "options": [
              "My life",
              "A new season",
              "A calling"
            ]
          },
          {
            "key": "scripture-you-would-like-read",
            "label": "Scripture you would like read",
            "required": false,
            "kind": "text"
          },
          {
            "key": "your-story",
            "label": "Your story",
            "required": false,
            "kind": "textarea"
          }
        ]
      },
      {
        "slug": "prayer-and-intercession",
        "name": "Prayer and Intercession",
        "desc": "A pastor and the prayer team pray with you.",
        "where": "Church or online",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "free",
        "prices": [],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "prayer-request",
            "label": "Prayer request",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "for-whom",
            "label": "For whom",
            "required": true,
            "kind": "choice",
            "options": [
              "Me",
              "Family",
              "Someone else"
            ]
          },
          {
            "key": "who-may-see-it",
            "label": "Who may see it",
            "required": true,
            "kind": "choice",
            "options": [
              "Pastors only",
              "Prayer team"
            ]
          },
          {
            "key": "how-long-to-pray",
            "label": "How long to pray",
            "required": true,
            "kind": "choice",
            "options": [
              "Once",
              "Weekly for a month"
            ]
          },
          {
            "key": "mode",
            "label": "Mode",
            "required": false,
            "kind": "choice",
            "options": [
              "In person",
              "Online",
              "Prayer list only"
            ]
          }
        ]
      },
      {
        "slug": "new-believer-dedication-welcome-service",
        "name": "New Believer Dedication / Welcome Service",
        "desc": "Welcoming someone who has just received Christ.",
        "where": "At church, during worship",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "free",
        "prices": [],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "new-believer-s-full-name",
            "label": "New believer's full name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "date-received-christ",
            "label": "Date received Christ",
            "required": true,
            "kind": "date"
          },
          {
            "key": "who-invited-or-led-them",
            "label": "Who invited or led them",
            "required": false,
            "kind": "text"
          },
          {
            "key": "next-steps-wanted",
            "label": "Next steps wanted",
            "required": false,
            "kind": "checks",
            "options": [
              "New believers' class",
              "Life group",
              "Water baptism"
            ]
          },
          {
            "key": "preferred-sunday",
            "label": "Preferred Sunday",
            "required": true,
            "kind": "date",
            "hint": "A Sunday, please."
          }
        ]
      }
    ]
  },
  {
    "key": "memorial",
    "name": "Memorial & Bereavement",
    "note": "Church and pastoral arrangements only. Not the funeral home, casket, burial plot or transportation. A fee waiver can be asked for in the form.",
    "services": [
      {
        "slug": "funeral-service",
        "name": "Funeral Service",
        "desc": "A Christian funeral gathering led by a pastor, including worship, Scripture readings, prayers, and a message of hope.",
        "where": "Funeral home, home, cemetery or church",
        "who": "Family members",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 3000,
            "max": 8000
          }
        ],
        "access": "all",
        "accessNote": "Family members",
        "minutes": 120,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "full-name-of-the-deceased",
            "label": "Full name of the deceased",
            "required": true,
            "kind": "text"
          },
          {
            "key": "date-of-birth-and-date-of-passing",
            "label": "Date of birth and date of passing",
            "required": true,
            "kind": "date"
          },
          {
            "key": "church-connection",
            "label": "Church connection",
            "required": true,
            "kind": "choice",
            "options": [
              "Member",
              "Family of a member",
              "Not a member"
            ]
          },
          {
            "key": "wake-or-viewing-dates",
            "label": "Wake or viewing dates",
            "required": false,
            "kind": "text"
          },
          {
            "key": "service-nights-during-the-wake",
            "label": "Service nights during the wake",
            "required": false,
            "kind": "text"
          },
          {
            "key": "language-and-song-leader",
            "label": "Language and song leader",
            "required": false,
            "kind": "text"
          },
          {
            "key": "songs-scripture-readings-and-tributes",
            "label": "Songs, Scripture readings and tributes",
            "required": false,
            "kind": "textarea"
          },
          {
            "key": "transportation",
            "label": "Transportation",
            "required": true,
            "kind": "choice",
            "options": [
              "Family fetches",
              "Pastor drives"
            ]
          }
        ]
      },
      {
        "slug": "memorial-service",
        "name": "Memorial Service",
        "desc": "A gathering to remember and honor a departed loved one.",
        "where": "Church or your venue",
        "who": "Family members",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 2000,
            "max": 5000
          }
        ],
        "access": "all",
        "accessNote": "Family members",
        "minutes": 90,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "name-of-the-departed",
            "label": "Name of the departed",
            "required": true,
            "kind": "text"
          },
          {
            "key": "date-of-passing",
            "label": "Date of passing",
            "required": true,
            "kind": "date"
          },
          {
            "key": "occasion",
            "label": "Occasion",
            "required": true,
            "kind": "choice",
            "options": [
              "First death anniversary",
              "Yearly remembrance",
              "Other"
            ]
          },
          {
            "key": "tribute-speakers",
            "label": "Tribute speakers",
            "required": false,
            "kind": "textarea"
          }
        ]
      },
      {
        "slug": "celebration-of-life",
        "name": "Celebration of Life",
        "desc": "A special gathering celebrating the life, memories, and legacy of the departed.",
        "where": "Church or your venue",
        "who": "Family members",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 2000,
            "max": 5000
          }
        ],
        "access": "all",
        "accessNote": "Family members",
        "minutes": 90,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "name-of-the-loved-one",
            "label": "Name of the loved one",
            "required": true,
            "kind": "text"
          },
          {
            "key": "life-story-and-testimony",
            "label": "Life story and testimony",
            "required": false,
            "kind": "textarea"
          },
          {
            "key": "program-parts",
            "label": "Program parts",
            "required": true,
            "kind": "checks",
            "options": [
              "Worship",
              "Tributes",
              "Slideshow",
              "Message"
            ]
          },
          {
            "key": "tribute-speakers",
            "label": "Tribute speakers",
            "required": false,
            "kind": "textarea"
          }
        ]
      },
      {
        "slug": "burial-interment-prayer",
        "name": "Burial / Interment Prayer",
        "desc": "A pastoral prayer and Scripture reading during the burial.",
        "where": "At the cemetery",
        "who": "Family members",
        "docs": "",
        "note": "Usually booked together with the Funeral Service.",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 1500,
            "max": 4000
          }
        ],
        "access": "all",
        "accessNote": "Family members",
        "minutes": 60,
        "venues": {
          "church": false,
          "venue": true
        },
        "fields": [
          {
            "key": "cemetery-or-memorial-park",
            "label": "Cemetery or memorial park",
            "required": true,
            "kind": "text"
          },
          {
            "key": "burial-date-and-time",
            "label": "Burial date and time",
            "required": true,
            "kind": "date"
          },
          {
            "key": "lot-or-section",
            "label": "Lot or section",
            "required": false,
            "kind": "text"
          },
          {
            "key": "procession-starts-from-and-when",
            "label": "Procession starts from, and when",
            "required": false,
            "kind": "text"
          },
          {
            "key": "pastor-s-transport",
            "label": "Pastor's transport",
            "required": true,
            "kind": "choice",
            "options": [
              "Family fetches",
              "Pastor drives"
            ]
          }
        ]
      },
      {
        "slug": "bereavement-pastoral-care",
        "name": "Bereavement Pastoral Care",
        "desc": "Spiritual encouragement, prayer, and support for grieving families.",
        "where": "Home, church or online",
        "who": "Family members",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 500,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "Family members",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "family-name-and-contact-person",
            "label": "Family name and contact person",
            "required": true,
            "kind": "text",
            "placeholder": "Names and mobile numbers"
          },
          {
            "key": "who-passed-away-and-when",
            "label": "Who passed away, and when",
            "required": true,
            "kind": "text"
          },
          {
            "key": "care-wanted",
            "label": "Care wanted",
            "required": true,
            "kind": "choice",
            "options": [
              "Home visit",
              "Call",
              "Counseling"
            ]
          },
          {
            "key": "how-often",
            "label": "How often",
            "required": true,
            "kind": "choice",
            "options": [
              "Once",
              "Weekly for a month"
            ]
          },
          {
            "key": "anyone-needing-special-care",
            "label": "Anyone needing special care",
            "required": false,
            "kind": "textarea",
            "placeholder": "e.g. children"
          }
        ]
      }
    ]
  },
  {
    "key": "occasions",
    "name": "Special Occasions",
    "note": "",
    "services": [
      {
        "slug": "birthday-thanksgiving-and-blessing",
        "name": "Birthday Thanksgiving and Blessing",
        "desc": "Thanking God for another year of life.",
        "where": "Church or your venue",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 500,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "celebrant-s-name",
            "label": "Celebrant's name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "birthday-and-age",
            "label": "Birthday and age",
            "required": true,
            "kind": "text"
          },
          {
            "key": "program-wanted",
            "label": "Program wanted",
            "required": true,
            "kind": "choice",
            "options": [
              "Prayer only",
              "Short worship and message",
              "Full service"
            ]
          },
          {
            "key": "fellowship-meal-after",
            "label": "Fellowship meal after?",
            "required": false,
            "kind": "choice",
            "options": [
              "Yes",
              "No"
            ]
          }
        ]
      },
      {
        "slug": "graduation-thanksgiving",
        "name": "Graduation Thanksgiving",
        "desc": "Giving thanks for a finished course of study.",
        "where": "Church or your venue",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 500,
            "max": 1000
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "graduate-s-name",
            "label": "Graduate's name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "school-and-course-or-level",
            "label": "School and course or level",
            "required": true,
            "kind": "text"
          },
          {
            "key": "graduation-date",
            "label": "Graduation date",
            "required": true,
            "kind": "date"
          },
          {
            "key": "program-wanted",
            "label": "Program wanted",
            "required": false,
            "kind": "choice",
            "options": [
              "Prayer only",
              "Short worship and message",
              "Full service"
            ]
          }
        ]
      },
      {
        "slug": "business-dedication",
        "name": "Business Dedication",
        "desc": "Committing a business and its people to God.",
        "where": "At the business",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 1000,
            "max": 3000
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": false,
          "venue": true
        },
        "fields": [
          {
            "key": "business-name-and-type",
            "label": "Business name and type",
            "required": true,
            "kind": "text"
          },
          {
            "key": "owners",
            "label": "Owners",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "opening-or-launch-date",
            "label": "Opening or launch date",
            "required": false,
            "kind": "date"
          },
          {
            "key": "staff-attending",
            "label": "Staff attending",
            "required": false,
            "kind": "number"
          },
          {
            "key": "what-to-dedicate",
            "label": "What to dedicate",
            "required": true,
            "kind": "checks",
            "options": [
              "Premises",
              "Vehicles",
              "Equipment"
            ]
          }
        ]
      },
      {
        "slug": "vehicle-dedication",
        "name": "Vehicle Dedication",
        "desc": "Prayer for a new vehicle and safe travels.",
        "where": "Church parking or your place",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 500,
            "max": 1500
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "owner-s-name",
            "label": "Owner's name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "vehicle-type",
            "label": "Vehicle type",
            "required": true,
            "kind": "choice",
            "options": [
              "Car",
              "Motorcycle",
              "Van",
              "Truck",
              "Other"
            ]
          },
          {
            "key": "make-model-and-plate-number",
            "label": "Make, model and plate number",
            "required": true,
            "kind": "text"
          },
          {
            "key": "how-many-vehicles",
            "label": "How many vehicles",
            "required": false,
            "kind": "number"
          }
        ]
      },
      {
        "slug": "church-building-dedication",
        "name": "Church Building Dedication",
        "desc": "Dedicating a new church building or extension.",
        "where": "At the building",
        "who": "Church leaders · Senior Pastor approves",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 3000,
            "max": 8000
          }
        ],
        "access": "all",
        "accessNote": "Church leaders · Senior Pastor approves",
        "minutes": 90,
        "venues": {
          "church": false,
          "venue": true
        },
        "fields": [
          {
            "key": "church-or-branch-name",
            "label": "Church or branch name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "building-type",
            "label": "Building type",
            "required": true,
            "kind": "choice",
            "options": [
              "Sanctuary",
              "Extension",
              "Hall",
              "Other"
            ]
          },
          {
            "key": "dedication-date-and-program-length",
            "label": "Dedication date and program length",
            "required": true,
            "kind": "text"
          },
          {
            "key": "officiating-and-guest-pastors",
            "label": "Officiating and guest pastors",
            "required": false,
            "kind": "textarea"
          },
          {
            "key": "plaque-or-ribbon-cutting",
            "label": "Plaque or ribbon cutting",
            "required": false,
            "kind": "choice",
            "options": [
              "Plaque",
              "Ribbon cutting",
              "Both",
              "Neither"
            ]
          }
        ]
      },
      {
        "slug": "ministry-commissioning",
        "name": "Ministry Commissioning",
        "desc": "Sending people out to serve in a ministry.",
        "where": "At church, during worship",
        "who": "Ministry heads",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "staff",
        "accessNote": "Ministry heads",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "ministry",
            "label": "Ministry",
            "required": true,
            "kind": "text"
          },
          {
            "key": "people-to-be-commissioned",
            "label": "People to be commissioned",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "commissioning-sunday",
            "label": "Commissioning Sunday",
            "required": true,
            "kind": "date",
            "hint": "A Sunday, please."
          }
        ]
      },
      {
        "slug": "missionary-commissioning",
        "name": "Missionary Commissioning",
        "desc": "Praying over missionaries before they are sent.",
        "where": "At church, during worship",
        "who": "Pastors and Admins",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "staff",
        "accessNote": "Pastors and Admins",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "missionary-or-missionaries",
            "label": "Missionary or missionaries",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "mission-field-and-sending-organization",
            "label": "Mission field and sending organization",
            "required": true,
            "kind": "text"
          },
          {
            "key": "sending-date",
            "label": "Sending date",
            "required": true,
            "kind": "date"
          },
          {
            "key": "length-of-service",
            "label": "Length of service",
            "required": false,
            "kind": "choice",
            "options": [
              "Short-term",
              "Long-term"
            ]
          },
          {
            "key": "prayer-and-support-needs",
            "label": "Prayer and support needs",
            "required": false,
            "kind": "textarea"
          }
        ]
      },
      {
        "slug": "new-job-career-thanksgiving",
        "name": "New Job / Career Thanksgiving",
        "desc": "Thanking God for a new job or promotion.",
        "where": "Church or your venue",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 500,
            "per": ""
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "name",
            "label": "Name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "new-job-or-role",
            "label": "New job or role",
            "required": false,
            "kind": "text"
          },
          {
            "key": "start-date",
            "label": "Start date",
            "required": false,
            "kind": "date"
          },
          {
            "key": "program-wanted",
            "label": "Program wanted",
            "required": false,
            "kind": "choice",
            "options": [
              "Prayer only",
              "Short worship and message",
              "Full service"
            ]
          }
        ]
      },
      {
        "slug": "retirement-thanksgiving",
        "name": "Retirement Thanksgiving",
        "desc": "Honoring years of work and a new season.",
        "where": "Church or your venue",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 500,
            "max": 1000
          }
        ],
        "access": "all",
        "accessNote": "",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "retiree-s-name",
            "label": "Retiree's name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "organization-and-years-of-service",
            "label": "Organization and years of service",
            "required": true,
            "kind": "text"
          },
          {
            "key": "retirement-date",
            "label": "Retirement date",
            "required": true,
            "kind": "date"
          },
          {
            "key": "tribute-speakers",
            "label": "Tribute speakers",
            "required": false,
            "kind": "textarea"
          }
        ]
      }
    ]
  },
  {
    "key": "ministry",
    "name": "Church & Ministry",
    "note": "",
    "services": [
      {
        "slug": "church-anniversary-celebration",
        "name": "Church Anniversary Celebration",
        "desc": "Celebrating God's faithfulness to the church.",
        "where": "At church",
        "who": "Admins",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 5000,
            "max": 15000
          }
        ],
        "access": "staff",
        "accessNote": "Admins",
        "minutes": 120,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "anniversary-number-and-date",
            "label": "Anniversary number and date",
            "required": true,
            "kind": "text"
          },
          {
            "key": "theme",
            "label": "Theme",
            "required": true,
            "kind": "text"
          },
          {
            "key": "guest-speaker",
            "label": "Guest speaker",
            "required": false,
            "kind": "text"
          },
          {
            "key": "program-parts",
            "label": "Program parts",
            "required": true,
            "kind": "checks",
            "options": [
              "Worship",
              "Message",
              "Testimonies",
              "Fellowship"
            ]
          },
          {
            "key": "guests-from-other-churches",
            "label": "Guests from other churches",
            "required": false,
            "kind": "number"
          }
        ]
      },
      {
        "slug": "ministry-anniversary",
        "name": "Ministry Anniversary",
        "desc": "Thanksgiving for a ministry's years of service.",
        "where": "At church",
        "who": "Ministry heads",
        "docs": "",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 2000,
            "max": 5000
          }
        ],
        "access": "staff",
        "accessNote": "Ministry heads",
        "minutes": 120,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "ministry",
            "label": "Ministry",
            "required": true,
            "kind": "text"
          },
          {
            "key": "years-of-service",
            "label": "Years of service",
            "required": true,
            "kind": "number"
          },
          {
            "key": "date",
            "label": "Date",
            "required": true,
            "kind": "date"
          },
          {
            "key": "activities",
            "label": "Activities",
            "required": false,
            "kind": "checks",
            "options": [
              "Thanksgiving",
              "Recognition",
              "Fellowship"
            ]
          }
        ]
      },
      {
        "slug": "leadership-commissioning",
        "name": "Leadership Commissioning",
        "desc": "Laying hands on newly appointed leaders.",
        "where": "At church, during worship",
        "who": "Admins",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "staff",
        "accessNote": "Admins",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "leaders-and-their-roles",
            "label": "Leaders and their roles",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "term",
            "label": "Term",
            "required": false,
            "kind": "text"
          },
          {
            "key": "commissioning-sunday",
            "label": "Commissioning Sunday",
            "required": true,
            "kind": "date",
            "hint": "A Sunday, please."
          },
          {
            "key": "laying-of-hands-by",
            "label": "Laying of hands by",
            "required": true,
            "kind": "text"
          }
        ]
      },
      {
        "slug": "pastor-installation-service",
        "name": "Pastor Installation Service",
        "desc": "Installing a pastor into a new charge.",
        "where": "At church",
        "who": "Super Admin",
        "docs": "Ordination certificate",
        "note": "",
        "price": "range",
        "prices": [
          {
            "label": "",
            "min": 3000,
            "max": 8000
          }
        ],
        "access": "staff",
        "accessNote": "Super Admin",
        "minutes": 120,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "pastor",
            "label": "Pastor",
            "required": true,
            "kind": "text"
          },
          {
            "key": "position",
            "label": "Position",
            "required": true,
            "kind": "choice",
            "options": [
              "Senior",
              "Associate",
              "Head",
              "Youth Pastor"
            ]
          },
          {
            "key": "church-or-branch",
            "label": "Church or branch",
            "required": true,
            "kind": "text"
          },
          {
            "key": "installing-pastors",
            "label": "Installing pastors",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "date",
            "label": "Date",
            "required": true,
            "kind": "date"
          }
        ]
      },
      {
        "slug": "church-workers-dedication",
        "name": "Church Workers Dedication",
        "desc": "Dedicating volunteers and workers to their tasks.",
        "where": "At church, during worship",
        "who": "Admins",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "staff",
        "accessNote": "Admins",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "workers-and-their-tasks",
            "label": "Workers and their tasks",
            "required": true,
            "kind": "textarea"
          },
          {
            "key": "department",
            "label": "Department",
            "required": true,
            "kind": "text"
          },
          {
            "key": "date",
            "label": "Date",
            "required": true,
            "kind": "date"
          }
        ]
      },
      {
        "slug": "ministry-team-dedication",
        "name": "Ministry Team Dedication",
        "desc": "Praying over a whole ministry team.",
        "where": "At church, during worship",
        "who": "Ministry heads",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "staff",
        "accessNote": "Ministry heads",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "team",
            "label": "Team",
            "required": true,
            "kind": "text",
            "placeholder": "e.g. Praise and Worship"
          },
          {
            "key": "date",
            "label": "Date",
            "required": true,
            "kind": "date"
          },
          {
            "key": "song-or-verse-for-the-team",
            "label": "Song or verse for the team",
            "required": false,
            "kind": "text"
          }
        ]
      },
      {
        "slug": "outreach-and-mission-prayer-service",
        "name": "Outreach and Mission Prayer Service",
        "desc": "Sending an outreach team out with prayer.",
        "where": "Church or the outreach site",
        "who": "Ministry heads",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 1000,
            "per": ""
          }
        ],
        "access": "staff",
        "accessNote": "Ministry heads",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": true
        },
        "fields": [
          {
            "key": "outreach-name",
            "label": "Outreach name",
            "required": true,
            "kind": "text"
          },
          {
            "key": "place-and-dates",
            "label": "Place and dates",
            "required": true,
            "kind": "text"
          },
          {
            "key": "team-size-and-leader",
            "label": "Team size and leader",
            "required": true,
            "kind": "text"
          },
          {
            "key": "prayer-points",
            "label": "Prayer points",
            "required": true,
            "kind": "textarea"
          }
        ]
      }
    ]
  },
  {
    "key": "isom",
    "name": "ISOM",
    "note": "International School of Ministries. The first pastor to accept meets with you.",
    "services": [
      {
        "slug": "isom-enrollment-interview",
        "name": "ISOM Enrollment Interview",
        "desc": "Meet a pastor before you enroll: your calling, your schedule and your questions.",
        "where": "At the church",
        "who": "Members and guests",
        "docs": "",
        "note": "",
        "price": "free",
        "prices": [],
        "access": "all",
        "accessNote": "",
        "minutes": 45,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "your-church",
            "label": "Your church",
            "required": true,
            "kind": "choice",
            "options": [
              "JSCI",
              "Other church",
              "None yet"
            ]
          },
          {
            "key": "role-in-church",
            "label": "Role in church",
            "required": true,
            "kind": "choice",
            "options": [
              "Member",
              "Volunteer",
              "Ministry Leader",
              "Worship/Song Leader",
              "Usher",
              "Deacon",
              "Elder",
              "Pastor",
              "Other"
            ]
          },
          {
            "key": "years-as-a-believer",
            "label": "Years as a believer",
            "required": true,
            "kind": "number",
            "placeholder": "For example, 3"
          },
          {
            "key": "class-time",
            "label": "Which class time works for you?",
            "required": true,
            "kind": "choice",
            "options": [
              "Weeknights",
              "Saturdays",
              "Either"
            ]
          },
          {
            "key": "why-isom",
            "label": "Why do you want to join ISOM?",
            "required": false,
            "kind": "textarea",
            "placeholder": "Your calling, or what you hope to learn"
          }
        ]
      },
      {
        "slug": "isom-mentoring-session",
        "name": "ISOM Mentoring Session",
        "desc": "One-on-one time with a pastor for enrolled ISOM students.",
        "where": "At the church",
        "who": "ISOM students",
        "docs": "",
        "note": "",
        "price": "free",
        "prices": [],
        "access": "members",
        "accessNote": "Enrolled ISOM students",
        "minutes": 60,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "isom-batch",
            "label": "Your ISOM batch",
            "required": true,
            "kind": "text",
            "placeholder": "For example, Batch 2026"
          },
          {
            "key": "talk-about",
            "label": "What would you like to talk about?",
            "required": true,
            "kind": "choice",
            "options": [
              "Studies",
              "Ministry practice",
              "Calling",
              "Personal"
            ]
          },
          {
            "key": "anything-else",
            "label": "Anything the pastor should read first",
            "required": false,
            "kind": "textarea"
          }
        ]
      },
      {
        "slug": "isom-graduation-sending-service",
        "name": "ISOM Graduation & Sending Service",
        "desc": "A service that commissions a graduating batch and sends them out.",
        "where": "At the church",
        "who": "ISOM staff",
        "docs": "",
        "note": "",
        "price": "love",
        "prices": [
          {
            "label": "",
            "min": 0,
            "max": 5000,
            "per": ""
          }
        ],
        "access": "staff",
        "accessNote": "ISOM staff",
        "minutes": 120,
        "venues": {
          "church": true,
          "venue": false
        },
        "fields": [
          {
            "key": "batch",
            "label": "Batch",
            "required": true,
            "kind": "text",
            "placeholder": "For example, Batch 2026"
          },
          {
            "key": "number-of-graduates",
            "label": "Number of graduates",
            "required": true,
            "kind": "number"
          },
          {
            "key": "program-notes",
            "label": "Program notes",
            "required": false,
            "kind": "textarea",
            "placeholder": "Speakers, songs, the order of the service"
          }
        ]
      }
    ]
  }
];
