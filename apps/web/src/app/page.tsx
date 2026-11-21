import { Nav } from "@/components/Nav";
import { CityHero } from "@/components/hero/CityHero";
import { HeroCopy } from "@/components/hero/HeroCopy";

export default function Home() {
  return (
    <main id="top" className="overflow-hidden h-screen">
      <Nav />
      <div className="relative w-screen h-screen">
        <CityHero />
        <HeroCopy />
      </div>
    </main>
  );
}
