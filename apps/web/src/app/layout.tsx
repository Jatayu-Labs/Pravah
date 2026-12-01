import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pravah — Flash Flood Early Warning System',
  description:
    'Watershed-scale flash flood risk forecasting & early warning for Uttarakhand',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        className="min-h-screen bg-[#faf9f5] text-[#141413] antialiased selection:bg-[#cc785c]/20"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
