import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,

  /* /sw.js wurde bisher wie jede andere Datei unter public/ mit Vercels
     Standard-Caching ausgeliefert - der Browser hat dadurch eine neue
     Version oft erst nach einem zweiten App-Neustart ueberhaupt bemerkt,
     egal ob CACHE_NAME drin hochgezaehlt wurde. Service-Worker-Dateien
     muessen bei jedem Laden frisch vom Server geprueft werden, sonst
     greift ein Update nie zuverlaessig beim naechsten Neustart. */
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
