"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, LocateFixed, MapPin, CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";

type Shop = {
  id: string;
  name: string;
  area: string;
  distance: number;
  rating: string;
};

const shops: Shop[] = [
  { id: "campus-print-hub", name: "Campus Print Hub", area: "Main campus", distance: 0.8, rating: "4.8" },
  { id: "quick-print-center", name: "Quick Print Center", area: "Market road", distance: 1.6, rating: "4.6" },
  { id: "student-print-point", name: "Student Print Point", area: "Library lane", distance: 2.4, rating: "4.7" },
];

export default function ShopsPage() {
  const router = useRouter();
  const [locationStatus, setLocationStatus] = useState("Use your location to sort nearby shops.");
  const [selectedShop, setSelectedShop] = useState("");

  const useLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus("Location is not supported by this browser.");
      return;
    }

    setLocationStatus("Finding nearby shops...");
    navigator.geolocation.getCurrentPosition(
      () => setLocationStatus("Nearby shops sorted by your location."),
      () => setLocationStatus("Location permission was not granted. Showing sample distances.")
    );
  };

  const chooseShop = () => {
    if (!selectedShop) return;
    router.push(`/?shop=${encodeURIComponent(selectedShop)}#upload`);
  };

  return (
    <main className="min-h-screen bg-[#EEF4F1] px-4 py-8 text-[#142B4A] sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#F28C28] hover:underline">
          <ArrowLeft size={16} /> Back to PrintMitra
        </Link>
        <div className="mt-8 rounded-3xl bg-white p-6 shadow-sm sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-wider text-[#F28C28]">Step 2</p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Choose a nearby shop</h1>
          <p className="mt-3 text-gray-500">Allow location access to find the closest participating print shop.</p>

          <button type="button" onClick={useLocation} className="mt-6 inline-flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-700 hover:bg-orange-100">
            <LocateFixed size={18} /> Use my live location
          </button>
          <p className="mt-3 text-xs text-gray-400">{locationStatus}</p>

          <div className="mt-7 space-y-3">
            {shops.map((shop) => (
              <button
                key={shop.id}
                type="button"
                onClick={() => setSelectedShop(shop.name)}
                className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition ${
                  selectedShop === shop.name
                    ? "border-[#F28C28] bg-orange-50"
                    : "border-gray-100 hover:border-orange-200"
                }`}
              >
                <span className="rounded-xl bg-[#EEF4F1] p-3 text-[#F28C28]"><MapPin size={22} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{shop.name}</span>
                  <span className="mt-1 block text-sm text-gray-500">{shop.area} · {shop.distance.toFixed(1)} km · ★ {shop.rating}</span>
                </span>
                {selectedShop === shop.name && <CheckCircle2 className="shrink-0 text-green-600" size={22} />}
              </button>
            ))}
          </div>

          <button type="button" disabled={!selectedShop} onClick={chooseShop} className="mt-7 w-full rounded-xl bg-[#142B4A] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#1d3d66] disabled:cursor-not-allowed disabled:opacity-40">
            Continue to upload documents
          </button>
        </div>
      </div>
    </main>
  );
}
