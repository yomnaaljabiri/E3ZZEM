import { useEffect, useState } from 'react';
import { fetchPrayerTimes, nextPrayer, PrayerDay } from '../lib/api';
import { useApp } from '../store/useApp';

export function usePrayerTimes() {
  const { city, country, calcMethod } = useApp((s) => s.settings);
  const [data, setData] = useState<PrayerDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(new Date());

  const load = () => {
    setLoading(true); setError(null);
    fetchPrayerTimes(city, country, calcMethod)
      .then((d) => setData(d))
      .catch((e) => setError(String(e?.message ?? e)))
      .finally(() => setLoading(false));
  };
  useEffect(load, [city, country, calcMethod]);
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30e3); return () => clearInterval(id); }, []);

  return { data, error, loading, reload: load, next: data ? nextPrayer(data, now) : null, now };
}

export const fmtIn = (min: number, ar = false) => {
  const h = Math.floor(min / 60), m = min % 60;
  if (ar) return h ? `${h} س ${m} د` : `${m} د`;
  return h ? `${h}h ${m}m` : `${m}m`;
};
