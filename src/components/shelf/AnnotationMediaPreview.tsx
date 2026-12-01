import { useEffect, useState } from "react";
import { loadMediaAssetBlob } from "@/db";

export function AnnotationMediaPreview({
  assetId,
  kind,
}: {
  assetId: string;
  kind: "voice" | "image";
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    void loadMediaAssetBlob(assetId).then((loaded) => {
      if (cancelled) return;
      if (!loaded) {
        setMissing(true);
        return;
      }
      objectUrl = URL.createObjectURL(loaded.blob);
      setUrl(objectUrl);
    });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [assetId]);

  if (missing) {
    return (
      <p className="mt-1.5 text-xs text-muted-foreground">Media file missing on this device.</p>
    );
  }

  if (!url) {
    return <p className="mt-1.5 text-xs text-muted-foreground">Loading media…</p>;
  }

  if (kind === "voice") {
    return <audio controls src={url} preload="metadata" className="mt-2 h-8 w-full" />;
  }

  return (
    <img
      src={url}
      alt="Attached note"
      className="mt-2 max-h-48 w-auto rounded border border-border object-contain"
    />
  );
}
