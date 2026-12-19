import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Sora, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import UpdateWatcher from "./components/UpdateWatcher";

const geistSans = Geist({
variable: "--font-geist-sans",
subsets: ["latin"],
});

const geistMono = Geist_Mono({
variable: "--font-geist-mono",
subsets: ["latin"],
});

// App fonts: Sora for headings, scores and the logo (bold, geometric), Plus Jakarta Sans for everything else.
// Burmese text falls back to Noto Sans Myanmar (loaded in lib/i18n.tsx). The weights are set in globals.css.
const sora = Sora({
variable: "--font-sora",
subsets: ["latin"],
weight: ["500", "600", "700", "800"],
});

const jakarta = Plus_Jakarta_Sans({
variable: "--font-jakarta",
subsets: ["latin"],
weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
title: "Potentia",
description: "Your transformation, guided by AI",
manifest: "/manifest.json",
icons: {
icon: [
{ url: "/icon-192.png", sizes: "192x192", type: "image/png" },
{ url: "/icon-512.png", sizes: "512x512", type: "image/png" },
],
apple: "/apple-touch-icon.png",
},
appleWebApp: {
capable: true,
statusBarStyle: "black-translucent",
title: "Potentia",
},
formatDetection: {
telephone: false,
},
};

export const viewport: Viewport = {
width: "device-width",
initialScale: 1,
maximumScale: 1,
userScalable: false,
viewportFit: "cover",
themeColor: "#050505",
};

export default function RootLayout({
children,
}: Readonly<{
children: React.ReactNode;
}>) {
return (
<html
lang="en"
className={`${geistSans.variable} ${geistMono.variable} ${sora.variable} ${jakarta.variable} h-full antialiased`}
>
<body className="min-h-full flex flex-col overscroll-none select-none">
<UpdateWatcher />
{children}
</body>
</html>
);
}


