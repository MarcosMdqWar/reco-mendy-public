import type { Metadata, Viewport } from "next";
import { Noto_Sans, Figtree } from "next/font/google"; // Fuente
import "./globals.css";
import { cn } from "@/lib/utils";
import LoadingScreen from "@/components/loading-screen";

const figtree = Figtree({subsets:['latin'],variable:'--font-sans'});

const notoSans = Noto_Sans({
  subsets: ["latin"],
  weight: ["100", "400", "700"], // Pesos de la fuente
  variable: "--font-space", // Variable CSS
});

export const metadata: Metadata = {
  title: "Reco-Mendy | Tu recomendador",
  description: "Encontrá tu próxima película favorita",
};

// minimumScale permite alejar el zoom más allá de 1x (para ver contenido ancho
// en pantallas chicas); no se limita el zoom máximo ni se desactiva el zoom.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 0.5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={cn("h-full", "antialiased", notoSans.variable, "font-sans", figtree.variable)}>
      <body className="min-h-full flex flex-col font-sans">
        <LoadingScreen /> 
        {children}
      </body>
    </html>
  );
}

