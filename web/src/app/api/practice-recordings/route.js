import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { uploadBufferToCloudinary, deleteFromCloudinary, isCloudinaryUrl } from '@/lib/cloudinary';
import { actorById, entriesOf, nk } from '@/lib/pawServer';

export const dynamic = 'force-dynamic';
// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// Who may add, change or remove practice recordings:
//   add     anyone on that Sunday's lineup (any part), the Schedule Plotter or
//           an admin, or someone given recording access on it
//   change  the person who recorded it, that Sunday's Song Leader, or an admin
//   remove  the person who recorded it, or an admin
// The Ministry app goes through /api/ministry/recordings, which checks its
// own sign-in first and passes the account on.
const SONG_TYPES = ['Slow Song', 'Fast Song'];
const deny = (message, status = 403) => NextResponse.json({ success: false, message }, { status });
const actorIdFrom = (request, body) => String(body?.actorId || new URL(request.url).searchParams.get('actorId') || request.headers.get('x-actor-id') || '').trim();

// ==================== GET ====================
// Fetch practice recordings, optionally filtered by schedule_id or schedule_date
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const scheduleId = searchParams.get('schedule_id');
    const scheduleDate = searchParams.get('schedule_date');
    const songType = searchParams.get('song_type');
    const type = searchParams.get('type'); // 'listing' = grouped by schedule

    // Single recording
    if (id) {
      const { data, error } = await supabase.from('practice_recordings').select('*').eq('id', id).single();
      if (error) throw error;
      return NextResponse.json({ success: true, data });
    }

    // Listing mode: get all recordings grouped with schedule info
    if (type === 'listing') {
      const { data: recordings, error } = await supabase
        .from('practice_recordings')
        .select('*')
        .order('schedule_date', { ascending: false });
      if (error) throw error;

      // Get associated schedules
      const scheduleIds = [...new Set((recordings || []).map(r => r.schedule_id))];
      let schedules = [];
      if (scheduleIds.length > 0) {
        const { data: schedData } = await supabase
          .from('schedules')
          .select('schedule_id, song_leader, backup_singers, schedule_date, practice_date, slow_songs, fast_songs, status')
          .in('schedule_id', scheduleIds);
        schedules = schedData || [];
      }

      // Group recordings by schedule
      const scheduleMap = {};
      schedules.forEach(s => { scheduleMap[s.schedule_id] = s; });

      const grouped = {};
      (recordings || []).forEach(rec => {
        if (!grouped[rec.schedule_id]) {
          const sched = scheduleMap[rec.schedule_id] || {};
          grouped[rec.schedule_id] = {
            schedule_id: rec.schedule_id,
            schedule_date: rec.schedule_date,
            song_leader: sched.song_leader || 'Unknown',
            backup_singers: sched.backup_singers || [],
            slow_songs: sched.slow_songs || [],
            fast_songs: sched.fast_songs || [],
            practice_date: sched.practice_date || null,
            recordings: [],
          };
        }
        grouped[rec.schedule_id].recordings.push(rec);
      });

      return NextResponse.json({ success: true, data: Object.values(grouped) });
    }

    // Filtered list
    let query = supabase.from('practice_recordings').select('*');
    if (scheduleId) query = query.eq('schedule_id', scheduleId);
    if (scheduleDate) query = query.eq('schedule_date', scheduleDate);
    if (songType) query = query.eq('song_type', songType);
    query = query.order('created_at', { ascending: false });

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('GET /api/practice-recordings error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// ==================== POST ====================
// Upload a practice recording (audio file) to Cloudinary
export async function POST(request) {
  try {
    const contentType = request.headers.get('content-type') || '';

    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json({ success: false, message: 'Multipart form data required' }, { status: 400 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const scheduleId = formData.get('schedule_id');
    const scheduleDate = formData.get('schedule_date');
    const songType = formData.get('song_type');
    const title = formData.get('title');
    const description = formData.get('description') || '';
    const recordedBy = formData.get('recorded_by') || null;
    const recordedByName = formData.get('recorded_by_name') || '';

    if (!file || !scheduleId || !scheduleDate || !songType || !title) {
      return NextResponse.json({ success: false, message: 'File, schedule_id, schedule_date, song_type, and title are required' }, { status: 400 });
    }
    if (typeof file === 'string') return deny('Choose a recording to upload.', 400);
    if (!SONG_TYPES.includes(String(songType))) return deny('Choose Slow Song or Fast Song.', 400);
    if (!/^(audio|video)\//.test(String(file.type || '')) && !/\.(m4a|aac|mp3|wav|ogg|webm|caf)$/i.test(file.name || '')) {
      return deny('Only audio recordings can be saved.', 400);
    }

    // Who is recording, and may they? (read fresh, never from the form's name)
    const actor = await actorById(recordedBy);
    if (!actor) return deny('Please sign in again.', 401);
    const { data: sched } = await supabase.from('schedules').select('*').eq('schedule_id', String(scheduleId)).maybeSingle();
    if (!sched) return deny('That lineup was not found. It may have been removed.', 404);
    let allowed = actor.isAdmin || actor.canPlot || entriesOf(sched).some((e) => e.key === nk(actor.name));
    if (!allowed) {
      const { data: others } = await supabase.from('practice_recordings').select('allowed_recorders').eq('schedule_id', sched.schedule_id);
      allowed = (others || []).some((r) => (r.allowed_recorders || []).some((a) => a?.id === actor.id || nk(a?.name) === nk(actor.name)));
    }
    if (!allowed) return deny("Only the people on that Sunday's lineup can record its practice.");

    const arrayBuffer = await file.arrayBuffer();
    const fileName = `Practice_${songType.replace(/\s/g, '')}_${sched.schedule_date}_${Date.now()}.${file.name.split('.').pop() || 'webm'}`;
    const mimeType = file.type || 'audio/webm';

    // Upload to Cloudinary
    const cloudinary = await uploadBufferToCloudinary(arrayBuffer, {
      fileName,
      mimeType,
      folder: 'JSCI-System/practice-recordings',
      resourceType: 'auto',
    });

    // Save metadata to Supabase
    const { data, error } = await supabase.from('practice_recordings').insert({
      schedule_id: sched.schedule_id,
      schedule_date: sched.schedule_date,
      song_type: songType,
      title: title.trim(),
      description: description.trim(),
      google_drive_file_id: cloudinary.publicId,
      google_drive_url: cloudinary.secureUrl,
      file_name: file.name,
      file_size_bytes: file.size,
      mime_type: mimeType,
      recorded_by: actor.id,
      recorded_by_name: actor.name || recordedByName,
    }).select().single();

    if (error) {
      try { await deleteFromCloudinary(cloudinary.publicId, cloudinary.resourceType); } catch (e) {}
      throw error;
    }

    return NextResponse.json({ success: true, data, message: 'Practice recording saved!' });
  } catch (error) {
    console.error('POST /api/practice-recordings error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// ==================== PUT ====================
// Update metadata or allowed_recorders
export async function PUT(request) {
  try {
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ success: false, message: 'Recording ID is required' }, { status: 400 });
    }
    const actor = await actorById(actorIdFrom(request, body));
    if (!actor) return deny('Please sign in again.', 401);
    const { data: rec } = await supabase.from('practice_recordings').select('id, recorded_by, schedule_id').eq('id', String(id)).maybeSingle();
    if (!rec) return deny('Recording not found.', 404);
    let mayChange = actor.isAdmin || rec.recorded_by === actor.id;
    if (!mayChange) {
      const { data: sched } = await supabase.from('schedules').select('song_leader').eq('schedule_id', rec.schedule_id).maybeSingle();
      mayChange = !!sched && nk(sched.song_leader) === nk(actor.name);
    }
    if (!mayChange) return deny('Only the person who recorded it, the Song Leader or an admin can change it.');
    // Only these can change; the file, the lineup and who recorded it stay.
    const updates = {};
    if (typeof body.title === 'string' && body.title.trim()) updates.title = body.title.trim().slice(0, 120);
    if (typeof body.description === 'string') updates.description = body.description.trim().slice(0, 500);
    if (Array.isArray(body.allowed_recorders)) {
      updates.allowed_recorders = body.allowed_recorders.slice(0, 40)
        .map((a) => ({ id: a?.id ? String(a.id) : null, name: String(a?.name || '').slice(0, 120) }))
        .filter((a) => a.id || a.name);
    }
    if (!Object.keys(updates).length) return deny('Nothing to change.', 400);

    const { data, error } = await supabase.from('practice_recordings').update(updates).eq('id', id).select().single();
    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('PUT /api/practice-recordings error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// ==================== DELETE ====================
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, message: 'Recording ID is required' }, { status: 400 });
    }
    const actor = await actorById(actorIdFrom(request));
    if (!actor) return deny('Please sign in again.', 401);
    const { data: owner } = await supabase.from('practice_recordings').select('recorded_by').eq('id', id).maybeSingle();
    if (!owner) return deny('Recording not found.', 404);
    if (!actor.isAdmin && owner.recorded_by !== actor.id) return deny('Only the person who recorded it or an admin can delete it.');

    // Get recording to find Cloudinary public ID
    let cloudPublicId = null;
    let cloudUrl = null;
    let mimeType = null;
    try {
      const { data: rec } = await supabase.from('practice_recordings').select('google_drive_file_id, google_drive_url, mime_type').eq('id', id).single();
      cloudPublicId = rec?.google_drive_file_id;
      cloudUrl = rec?.google_drive_url;
      mimeType = rec?.mime_type || '';
    } catch (e) {}

    // Delete from Cloudinary
    if (cloudPublicId && isCloudinaryUrl(cloudUrl || '')) {
      try {
        const hintedType = mimeType.startsWith('image/') ? 'image' : (mimeType.startsWith('video/') || mimeType.startsWith('audio/')) ? 'video' : 'raw';
        await deleteFromCloudinary(cloudPublicId, hintedType);
      } catch (e) { console.warn('Cloudinary delete warning:', e.message); }
    }

    // Delete from Supabase
    const { error } = await supabase.from('practice_recordings').delete().eq('id', id);
    if (error) throw error;

    return NextResponse.json({ success: true, message: 'Practice recording deleted' });
  } catch (error) {
    console.error('DELETE /api/practice-recordings error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
