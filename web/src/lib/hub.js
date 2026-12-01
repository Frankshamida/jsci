// ============================================================
// The Community Hub (Dashboard > Community Hub, components/hub): its post
// types, the feed's order, Joy's kindness check, birthdays, and the Today
// column's verse, trivia and fun fact.
// Pure data and functions - safe on the server and in the browser.
// ============================================================

import { checkWords } from '@/lib/chat';

// ---- Post types ----
// `post` is an ordinary post (text and/or photos). An announcement is for the
// pastors and admins; an `event` post is written by the events system itself.
export const POST_TYPES = [
  { key: 'post', label: 'Post', short: 'Photo', icon: 'fa-image', tone: 'photo', placeholder: 'What would you like to share?' },
  { key: 'verse', label: 'Verse', short: 'Verse', icon: 'fa-book-bible', tone: 'verse', placeholder: 'What does this verse mean to you?' },
  { key: 'prayer', label: 'Prayer request', short: 'Prayer', icon: 'fa-hands-praying', tone: 'prayer', placeholder: 'What can the church pray with you about?' },
  { key: 'testimony', label: 'Testimony', short: 'Testimony', icon: 'fa-sun', tone: 'testimony', placeholder: 'What has God done?' },
  { key: 'announcement', label: 'Announcement', short: 'Announcement', icon: 'fa-bullhorn', tone: 'announce', placeholder: 'What does the church need to know?', staffOnly: true },
];
export const POST_TYPE_KEYS = [...POST_TYPES.map((t) => t.key), 'event'];
export const typeOf = (post) => (POST_TYPE_KEYS.includes(post?.post_type) ? post.post_type : 'post');
export const typeInfo = (key) => POST_TYPES.find((t) => t.key === key)
  || (key === 'event' ? { key: 'event', label: 'Event', icon: 'fa-calendar-days', tone: 'announce' } : POST_TYPES[0]);

// The feed's filters (left column on a laptop, chips on a phone).
export const FEED_FILTERS = [
  { key: 'all', label: 'All posts', icon: 'fa-house' },
  { key: 'photo', label: 'Photos', icon: 'fa-image' },
  { key: 'prayer', label: 'Prayer requests', icon: 'fa-hands-praying' },
  { key: 'verse', label: 'Verses', icon: 'fa-book-bible' },
  { key: 'testimony', label: 'Testimonies', icon: 'fa-sun' },
  { key: 'announcement', label: 'Announcements', icon: 'fa-bullhorn' },
  { key: 'event', label: 'Events', icon: 'fa-calendar-days' },
];
export const passesFilter = (post, filter) => {
  if (filter === 'all') return true;
  if (filter === 'photo') return (post.images || []).length > 0 && typeOf(post) !== 'event';
  return typeOf(post) === filter;
};

export const REACTION_LABELS = { heart: 'Love', fire: 'Fire', praise: 'Praise' };

// ---- New since the last visit ----
// `lastSeen` is the previous visit (ISO, from /api/community/visit). Nothing
// is new on a first visit, so a first-timer is not told 200 posts are new.
export const isNewPost = (post, lastSeen, viewerId) => !!lastSeen
  && !post.mine && post.author_id !== viewerId
  && new Date(post.created_at).getTime() > new Date(lastSeen).getTime();

// ---- "For you": today's order, kept ----
// Pinned first; then unseen, not yet reacted, comments and how new. Your own
// posts sink a little. Called once per set of posts, so a reaction does not
// reshuffle the feed under the reader's thumb.
export function forYouScore(post, { lastSeen, viewerId, now = Date.now() }) {
  let s = isNewPost(post, lastSeen, viewerId) ? 100 : 0;
  const own = post.mine || post.author_id === viewerId;
  if (!post.myReaction && !own) s += 50;
  s += Math.min((post.reactionCounts?.total || 0) * 2, 20) + Math.min((post.commentCount || 0) * 3, 30);
  const hrs = (now - new Date(post.created_at).getTime()) / 3600000;
  s += hrs < 1 ? 40 : hrs < 6 ? 25 : hrs < 24 ? 15 : hrs < 72 ? 5 : 0;
  if (own) s -= 30;
  return s;
}
export function orderPosts(posts, { tab = 'foryou', lastSeen, viewerId }) {
  const pinned = posts.filter((p) => p.is_pinned);
  const rest = posts.filter((p) => !p.is_pinned);
  const newest = (a, b) => new Date(b.created_at) - new Date(a.created_at);
  if (tab === 'latest') rest.sort(newest);
  else {
    const now = Date.now();
    rest.sort((a, b) => (forYouScore(b, { lastSeen, viewerId, now }) - forYouScore(a, { lastSeen, viewerId, now })) || newest(a, b));
  }
  return [...pinned, ...rest];
}

// ---- Joy's kindness check ----
// Asks; never blocks. A Philippine mobile number, or words that may hurt
// (the same word list as live chat and Messages, lib/chat.js, plus a few).
// Posting anyway is allowed, and goes to the admins to look at.
const PHONE = /(\+?63|0)\s?9\d{2}[\s-]?\d{3}[\s-]?\d{4}/g;
const HARSH = /\b(stupid|idiot|dumb|hate you|shut up|useless|loser|tanga|bobo|gago|ulol|tarantado|bwisit|leche|pakyu|yawa|buang|piste|walay pulos)\b/i;
export function kindnessCheck(text) {
  const t = String(text || '');
  const words = checkWords(t);
  if (words === 'harmful') {
    return { reason: 'care', title: 'it sounds like you are carrying something heavy', text: 'You don’t have to carry it alone. A pastor would be glad to talk with you privately in Messages, today.', fix: null, care: true };
  }
  if (new RegExp(PHONE.source).test(t)) {
    return { reason: 'phone', title: 'there is a phone number in this post', text: 'Everyone in the church can read it. You could send it in Messages to the people who need it.', fix: 'Take the number out' };
  }
  if (words === 'abusive' || HARSH.test(t)) {
    return { reason: 'harsh', title: 'some words may hurt someone', text: 'Posts are read by the whole church family, including the person you may mean. Saying how you feel ("I was hurt when…") is easier to hear.', fix: null };
  }
  return null;
}
// The number goes, and so do the words that led to it ("text me at", "call").
const PHONE_LEAD = new RegExp(`(?:\\b(?:text|txt|call|message|msg|contact|reach)(?:\\s+(?:me|us))?(?:\\s+(?:at|on|via))?\\s*:?\\s*)?${PHONE.source}`, 'gi');
export const withoutPhones = (text) => String(text || '')
  .replace(PHONE_LEAD, '')
  .replace(/[ \t]{2,}/g, ' ')
  .replace(/\s*[,;:]\s*([!.?])/g, '$1')
  .replace(/\s+([!.,?])/g, '$1')
  .replace(/[,;:]\s*$/, '')
  .trim();

// ---- Time ----
export function ago(iso, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  if (m < 2880) return 'Yesterday';
  if (m < 10080) return `${Math.round(m / 1440)} days ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });
}
/** "a moment ago", "3 hours ago", "yesterday", "4 days ago", "on Nov 20". */
export function sinceLabel(iso, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 2) return 'a moment ago';
  if (m < 60) return `${m} minutes ago`;
  if (m < 1440) { const h = Math.round(m / 60); return `${h} hour${h === 1 ? '' : 's'} ago`; }
  if (m < 2880) return 'yesterday';
  if (m < 10080) return `${Math.round(m / 1440)} days ago`;
  return `on ${new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}`;
}
/** 'YYYY-MM-DD' in Manila for an instant. */
export const manilaDay = (ms = Date.now()) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
export const manilaHour = (ms = Date.now()) => Number(new Date(ms).toLocaleString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', hourCycle: 'h23' }));
export const greeting = (ms = Date.now()) => { const h = manilaHour(ms); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

// ---- Names ----
export const firstNameOf = (name) => String(name || '').trim().split(/\s+/)[0] || '';
export function initialsOf(name) {
  return String(name || '').replace(/^(Ptr\.|Pastor|Ate|Kuya)\s+/i, '').split(/\s+/).filter(Boolean)
    .map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';
}
const AVATAR_COLORS = ['#926C15', '#2563eb', '#15803d', '#c2410c', '#7c3aed', '#be123c', '#0e7490', '#4d7c0f'];
export const avatarColor = (name) => AVATAR_COLORS[[...String(name || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_COLORS.length];

// ---- Birthdays ----
export const BIRTHDAY_VERSES = [
  { verse: 'The Lord bless you and keep you; the Lord make his face shine on you and be gracious to you.', ref: 'Numbers 6:24-25' },
  { verse: 'For I know the plans I have for you, declares the Lord, plans to prosper you and not to harm you, plans to give you hope and a future.', ref: 'Jeremiah 29:11' },
  { verse: 'May He give you the desire of your heart and make all your plans succeed.', ref: 'Psalm 20:4' },
  { verse: 'This is the day the Lord has made; let us rejoice and be glad in it.', ref: 'Psalm 118:24' },
  { verse: 'Every good and perfect gift is from above, coming down from the Father of the heavenly lights.', ref: 'James 1:17' },
  { verse: 'Delight yourself in the Lord, and he will give you the desires of your heart.', ref: 'Psalm 37:4' },
  { verse: 'He has made everything beautiful in its time.', ref: 'Ecclesiastes 3:11' },
  { verse: 'I praise you because I am fearfully and wonderfully made; your works are wonderful, I know that full well.', ref: 'Psalm 139:14' },
];
/** The celebrant's verse for the day: the same all day, for everyone. */
export function birthdayVerse(name, day = manilaDay()) {
  let hash = 0;
  for (let i = 0; i < String(name || '').length; i += 1) hash = ((hash << 5) - hash) + name.charCodeAt(i);
  return BIRTHDAY_VERSES[Math.abs(hash + Number(day.slice(-2))) % BIRTHDAY_VERSES.length];
}
export const QUICK_WISHES = (first) => [`Happy birthday, ${first}! 🎂`, 'God bless you more! 🙏', 'Praying for a wonderful year ✨'];
export const WISH_EMOJI = ['🎂', '🎉', '🙏', '💐', '✨', '🥳'];

/**
 * Is `birthdate` ('YYYY-MM-DD') celebrated on `day` ('YYYY-MM-DD')? A Feb 29
 * birthday is kept on Feb 28 in a year without one.
 */
export function celebratesOn(birthdate, day) {
  const b = String(birthdate || '').slice(5, 10);
  if (!/^\d{2}-\d{2}$/.test(b)) return false;
  const md = day.slice(5);
  if (b === md) return true;
  const y = Number(day.slice(0, 4));
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return b === '02-29' && !leap && md === '02-28';
}

// ---- The Today column: Verse of the Hour, trivia with its fun fact ----
export const HOURLY_VERSES = [
  { ref: 'Jeremiah 29:11', text: 'For I know the plans I have for you, declares the Lord, plans to prosper you and not to harm you, plans to give you hope and a future.' },
  { ref: 'Philippians 4:13', text: 'I can do all things through Christ who strengthens me.' },
  { ref: 'Psalm 23:1', text: 'The Lord is my shepherd; I shall not want.' },
  { ref: 'Romans 8:28', text: 'And we know that in all things God works for the good of those who love him.' },
  { ref: 'Isaiah 41:10', text: 'So do not fear, for I am with you; do not be dismayed, for I am your God.' },
  { ref: 'Proverbs 3:5-6', text: 'Trust in the Lord with all your heart and lean not on your own understanding; in all your ways submit to him, and he will make your paths straight.' },
  { ref: 'John 3:16', text: 'For God so loved the world that he gave his one and only Son, that whoever believes in him shall not perish but have eternal life.' },
  { ref: 'Psalm 46:1', text: 'God is our refuge and strength, an ever-present help in trouble.' },
  { ref: 'Matthew 11:28', text: 'Come to me, all you who are weary and burdened, and I will give you rest.' },
  { ref: 'Joshua 1:9', text: 'Be strong and courageous. Do not be afraid; do not be discouraged, for the Lord your God will be with you wherever you go.' },
  { ref: 'Psalm 119:105', text: 'Your word is a lamp for my feet, a light on my path.' },
  { ref: 'Romans 12:2', text: 'Do not conform to the pattern of this world, but be transformed by the renewing of your mind.' },
  { ref: '2 Corinthians 5:7', text: 'For we live by faith, not by sight.' },
  { ref: 'Galatians 5:22-23', text: 'But the fruit of the Spirit is love, joy, peace, forbearance, kindness, goodness, faithfulness, gentleness and self-control.' },
  { ref: 'Hebrews 11:1', text: 'Now faith is confidence in what we hope for and assurance about what we do not see.' },
  { ref: '1 John 4:19', text: 'We love because he first loved us.' },
  { ref: 'Ephesians 2:8-9', text: 'For it is by grace you have been saved, through faith—and this is not from yourselves, it is the gift of God.' },
  { ref: 'Psalm 37:4', text: 'Take delight in the Lord, and he will give you the desires of your heart.' },
  { ref: 'Colossians 3:23', text: 'Whatever you do, work at it with all your heart, as working for the Lord, not for human masters.' },
  { ref: 'Lamentations 3:22-23', text: 'Because of the Lord\'s great love we are not consumed, for his compassions never fail. They are new every morning; great is your faithfulness.' },
  { ref: 'Psalm 91:1-2', text: 'Whoever dwells in the shelter of the Most High will rest in the shadow of the Almighty.' },
  { ref: 'Isaiah 40:31', text: 'But those who hope in the Lord will renew their strength. They will soar on wings like eagles.' },
  { ref: 'Matthew 6:33', text: 'But seek first his kingdom and his righteousness, and all these things will be given to you as well.' },
  { ref: '2 Timothy 1:7', text: 'For the Spirit God gave us does not make us timid, but gives us power, love and self-discipline.' },
];
export const BIBLE_FACTS = [
  'The Bible has 66 books — 39 in the Old Testament and 27 in the New Testament.',
  'The Bible was written by about 40 different authors over approximately 1,500 years.',
  'The longest chapter in the Bible is Psalm 119, with 176 verses.',
  'The shortest verse in the Bible is John 11:35 — "Jesus wept."',
  'The Bible has been translated into over 3,500 languages worldwide.',
  'There are 31,102 verses in the Bible.',
  'The word "love" appears 310 times in the King James Version.',
  'Methuselah is the oldest person in the Bible — he lived 969 years.',
  'The book of Esther never mentions the word "God" directly.',
  'The Psalms is the longest book in the Bible with 150 chapters.',
  'Jonah survived three days and three nights inside a great fish.',
  'Samuel was the youngest person in the Bible to hear God\'s voice.',
  'David defeated Goliath with just a sling and a single stone.',
  'Moses parted the Red Sea so the Israelites could escape Egypt.',
  'The burning bush that Moses saw was not consumed by the fire.',
  'The rainbow is God\'s promise to Noah to never flood the entire earth again.',
  'Jesus fed 5,000 people with just five loaves and two fish.',
  'Samson\'s strength came from his uncut hair as a Nazirite vow to God.',
  'Solomon\'s Temple took seven years to build.',
  'The Dead Sea Scrolls, discovered in 1947, contain the oldest known biblical manuscripts.',
  'The Star of Bethlehem guided the wise men to baby Jesus.',
  'Jesus is called the Lamb of God, symbolizing His sacrifice for humanity.',
  'Jesus gave Peter the "keys to the kingdom of heaven" in Matthew 16:19.',
  'The Garden of Eden had the Tree of Life and the Tree of Knowledge of Good and Evil.',
];
export const BIBLE_TRIVIA = [
  { q: 'Who built the ark?', a: 'Noah — he was commanded by God to build it before the great flood.' },
  { q: 'What are the first words of the Bible?', a: '"In the beginning God created the heavens and the earth." (Genesis 1:1)' },
  { q: 'How many days did God take to create the world?', a: 'Six days — He rested on the seventh day.' },
  { q: 'Who was the first king of Israel?', a: 'Saul — anointed by the prophet Samuel.' },
  { q: 'What is the last book of the Bible?', a: 'Revelation — written by the Apostle John.' },
  { q: 'Who was thrown into the lion\'s den?', a: 'Daniel — and God sent an angel to shut the lions\' mouths.' },
  { q: 'What did Moses receive on Mount Sinai?', a: 'The Ten Commandments — written on stone tablets by God.' },
  { q: 'Who betrayed Jesus?', a: 'Judas Iscariot — for 30 pieces of silver.' },
  { q: 'How many apostles did Jesus choose?', a: '12 apostles — who became the foundation of the early church.' },
  { q: 'Who denied Jesus three times?', a: 'Peter — just as Jesus had predicted.' },
  { q: 'What was Jesus\' first miracle?', a: 'Turning water into wine at the wedding in Cana.' },
  { q: 'Who was swallowed by a great fish?', a: 'Jonah — after trying to flee from God\'s command.' },
  { q: 'What is the Golden Rule?', a: '"Do unto others as you would have them do unto you." (Matthew 7:12)' },
  { q: 'Which two cities did God destroy?', a: 'Sodom and Gomorrah — because of their great wickedness.' },
  { q: 'Who wrote most of the Psalms?', a: 'King David — he wrote approximately 73 of the 150 Psalms.' },
  { q: 'What river was Jesus baptized in?', a: 'The Jordan River — by John the Baptist.' },
  { q: 'Who was the wisest man in the Bible?', a: 'King Solomon — God granted him extraordinary wisdom.' },
  { q: 'What did God create on the fourth day?', a: 'The sun, moon, and stars.' },
  { q: 'Who interpreted Pharaoh\'s dreams?', a: 'Joseph — predicting seven years of plenty and seven of famine.' },
  { q: 'What was Paul\'s name before conversion?', a: 'Saul of Tarsus — he persecuted Christians before meeting Jesus on the road to Damascus.' },
  { q: 'How old was Jesus when He began His ministry?', a: 'About 30 years old (Luke 3:23).' },
  { q: 'Who helped carry the cross for Jesus?', a: 'Simon of Cyrene — the Roman soldiers forced him.' },
  { q: 'What is the shortest book in the Bible?', a: '3 John — with only one chapter and 219 words in Greek.' },
  { q: 'Who climbed a tree to see Jesus?', a: 'Zacchaeus — a short tax collector who climbed a sycamore tree.' },
];
const rotate = (arr, everyMs, now) => arr[Math.floor(now / everyMs) % arr.length];
export const verseOfTheHour = (now = Date.now()) => rotate(HOURLY_VERSES, 3600000, now);
export const triviaNow = (now = Date.now()) => ({ ...rotate(BIBLE_TRIVIA, 5400000, now), fact: rotate(BIBLE_FACTS, 7200000, now) });

// ---- Church news between the posts ----
// After the 2nd, 5th and 7th post, in "All posts" only, at most one every few
// posts. A promo the reader hid stays hidden for a week (in this browser).
export const PROMO_SLOTS = [['isom', 1], ['give', 4], ['news', 6]];
export const PROMO_HIDE_MS = 7 * 24 * 3600 * 1000;
