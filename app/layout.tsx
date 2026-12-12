import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-display',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'HydroCalc — Kalkulator & Simulasi 3D Pengisian Air',
  description:
    'Hitung estimasi waktu pengisian gelas, bak mandi, tandon, drum, dan ember lengkap dengan visualisasi 3D interaktif, pengaturan isi awal, kalibrasi debit, dan countdown timer.',
  openGraph: {
    title: 'HydroCalc — Kalkulator & Simulasi 3D Pengisian Air',
    description:
      'Hitung estimasi waktu pengisian gelas, bak mandi, tandon, drum, dan ember lengkap dengan visualisasi 3D interaktif, pengaturan isi awal, kalibrasi debit, dan countdown timer.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'HydroCalc — Kalkulator & Simulasi 3D Pengisian Air',
    description:
      'Hitung estimasi waktu pengisian gelas, bak mandi, tandon, drum, dan ember lengkap dengan visualisasi 3D interaktif, pengaturan isi awal, kalibrasi debit, dan countdown timer.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#FAF7F2] text-[#18181B] font-sans antialiased selection:bg-[#D9F0F7] selection:text-[#18181B]"
      >
        {children}
      </body>
    </html>
  );
}
