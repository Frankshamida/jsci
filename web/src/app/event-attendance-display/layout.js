// The Attendance desk's name screen (Dashboard > Attendance > Name screen),
// for a TV or monitor facing the people coming in.
export const metadata = {
  title: 'Attendance Display',
  description: 'The welcome screen at the church door: every card tapped turns the ID over to that member\'s name.',
  robots: { index: false, follow: false },
  formatDetection: { telephone: false },
};

// Edge to edge, no pinch-zoom on a screen nobody should be zooming.
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#120c03',
};

export default function AttendanceDisplayLayout({ children }) {
  return children;
}
