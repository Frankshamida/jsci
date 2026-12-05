'use client';

import PawShell from './PawShell';
import MinistryMeetings from '@/components/meetings/MinistryMeetings';

// MEETINGS inside My Ministry: the same Ministry Meetings, with the My Ministry
// header and bell. Media is invited whenever Praise and Worship is; a meeting
// at worship or practice time asks "Schedule anyway?" first.
export default function MeetingsView({ userData, active, onOpen, onBellChanged, showToast, confirm }) {
  return (
    <PawShell title="Meetings" onOpen={onOpen} onBellChanged={onBellChanged} bell={!!active}>
      <MinistryMeetings userData={userData} active={active} onToast={showToast} onConfirm={confirm} hideTitle />
    </PawShell>
  );
}
