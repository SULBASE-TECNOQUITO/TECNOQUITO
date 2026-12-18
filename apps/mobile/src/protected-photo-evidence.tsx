import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { fetchMediaBlob, mediaObjectUrl } from "./api";
import { PhotoEvidence } from "./photo-carousel";

export function ProtectedPhotoEvidence({ photoKeys, token, title }: {
  photoKeys?: string | null;
  token: string | null;
  title?: string;
}) {
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    setUrls([]);
    if (!token || !photoKeys) return;
    let keys: string[];
    try {
      const parsed: unknown = JSON.parse(photoKeys);
      keys = Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string" && Boolean(key)) : [];
    } catch {
      return;
    }
    if (Platform.OS !== "web") {
      setUrls(keys.map(mediaObjectUrl));
      return;
    }

    let cancelled = false;
    const created: string[] = [];
    void Promise.all(keys.map(async (key) => {
      try {
        const blob = await fetchMediaBlob(token, key);
        if (cancelled) return null;
        const url = URL.createObjectURL(blob);
        created.push(url);
        return url;
      } catch {
        return null;
      }
    })).then((results) => {
      if (!cancelled) setUrls(results.filter((url): url is string => url !== null));
    });
    return () => {
      cancelled = true;
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [photoKeys, token]);

  const headers = Platform.OS !== "web" && token ? { Authorization: `Bearer ${token}` } : undefined;
  return <PhotoEvidence urls={urls} headers={headers} title={title} />;
}
