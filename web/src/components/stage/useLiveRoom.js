'use client';

// A Sunday Service's room: its live chat and its hearts, for a signed-in
// account. Used by the service stage on /sunday-service and Dashboard > Live.
//
// Browser Realtime cannot see these tables any more, so the room is asked
// again (lib/pollingConfig): every 8 s while the service is live, every 45 s
// for a replay, and not at all while the page is hidden.

import { useCallback, useEffect, useRef, useState } from 'react';
import { POLL_MS, useSmartPoll } from '@/lib/pollingConfig';

export function useLiveRoom({ viewer, streamId, live = false, active = true, showToast }) {
  const uid = viewer?.id || null;
  const name = [viewer?.firstname, viewer?.lastname].filter(Boolean).join(' ');
  const [room, setRoom] = useState(null); // { id, comments, hearts, mine, loaded }
  const [hearts, setHearts] = useState([]); // floating hearts: { id, x, d }
  const roomRef = useRef(streamId);
  roomRef.current = streamId;

  const load = useCallback(async () => {
    const id = roomRef.current;
    if (!id || !uid) return;
    const get = (path) => fetch(`${path}?stream_id=${id}&user_id=${uid}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(path))));
    const [comments, reactions] = await Promise.all([get('/api/live-streams/comments'), get('/api/live-streams/reactions')]);
    if (roomRef.current !== id) return; // another service was opened meanwhile
    setRoom({ id, comments: Array.isArray(comments) ? comments : [], hearts: reactions?.count || 0, mine: !!reactions?.userReacted, loaded: true });
  }, [uid]);

  // At once when a service is opened, then on the poll.
  const on = active && !!streamId && !!uid;
  useEffect(() => {
    setRoom(streamId ? { id: streamId, comments: [], hearts: 0, mine: false, loaded: false } : null);
    if (on) load().catch(() => {});
  }, [on, streamId, load]);
  useSmartPoll(load, live ? POLL_MS.liveRoom : POLL_MS.liveRoomReplay, {
    enabled: on,
    immediate: false,
    // Someone watching a live service sits still for a long time.
    pauseWhenIdle: !live,
  });

  const toggleHeart = async () => {
    if (!streamId || !uid || !room?.loaded) return;
    const adding = !room.mine;
    setRoom((r) => (r ? { ...r, mine: adding, hearts: Math.max(0, r.hearts + (adding ? 1 : -1)) } : r));
    if (adding) {
      const burst = Array.from({ length: 5 }, (_, i) => ({ id: `${Date.now()}-${i}`, x: Math.round(Math.random() * 40 - 20), d: i * 90 }));
      setHearts((h) => [...h, ...burst]);
      setTimeout(() => setHearts((h) => h.filter((x) => !burst.includes(x))), 1800);
    }
    try {
      const res = await fetch('/api/live-streams/reactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stream_id: streamId, user_id: uid, user_name: name }),
      });
      if (!res.ok) throw new Error('heart');
      load().catch(() => {});
    } catch {
      setRoom((r) => (r ? { ...r, mine: !adding, hearts: Math.max(0, r.hearts + (adding ? -1 : 1)) } : r));
      showToast?.('Your heart was not sent. Please try again.', 'warning');
    }
  };

  // { ok } or { ok: false, message, care } - care: words that sounded heavy,
  // kept out of the public chat (the route offers a Pastor instead).
  const sendComment = async (content, parentId) => {
    if (!streamId || !uid) return { ok: false };
    try {
      const res = await fetch('/api/live-streams/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stream_id: streamId, user_id: uid, content, parent_id: parentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, message: data.message, care: data.error === 'CARE' };
      await load().catch(() => {});
      return { ok: true };
    } catch {
      return { ok: false };
    }
  };

  const likeComment = async (commentId) => {
    setRoom((r) => (r ? {
      ...r,
      comments: r.comments.map((c) => {
        const flip = (x) => (x.id === commentId ? { ...x, liked: !x.liked, likeCount: Math.max(0, (x.likeCount || 0) + (x.liked ? -1 : 1)) } : x);
        return { ...flip(c), replies: (c.replies || []).map(flip) };
      }),
    } : r));
    await fetch('/api/live-streams/comments/like', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment_id: commentId, user_id: uid, user_name: name }),
    }).catch(() => {});
    load().catch(() => {});
  };

  const deleteComment = async (commentId) => {
    const res = await fetch(`/api/live-streams/comments?id=${commentId}&user_id=${uid}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) showToast?.('Your comment was not deleted. Please try again.', 'warning');
    load().catch(() => {});
  };

  return { room: room?.id === streamId ? room : null, hearts, toggleHeart, sendComment, likeComment, deleteComment };
}
