import { useState } from "react";
import { Button } from "@unicron/ui/button";
import { IS_MAC } from "./TitleBar";
import { Way, WaysPage } from "./WaysPage";

const KEY = "fontface.welcomed";

/** Whether the first-run page was put away (Show Them) on this computer, and how to. */
export function useWelcomed(): [boolean, () => void] {
  const [done, setDone] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  const finish = () => {
    setDone(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Not saved; it stays away for this session.
    }
  };
  return [done, finish];
}

/** All Fonts before there's a font of your own: it asks where yours are, and can be skipped. */
export function Welcome({
  installed,
  onAddFolder,
  onPurchases,
  onGoogle,
  onSkip,
}: {
  /** How many font families the computer came with or has installed. */
  installed: number;
  onAddFolder: () => void;
  onPurchases: () => void;
  onGoogle: () => void;
  onSkip: () => void;
}) {
  const computer = IS_MAC ? "Mac" : "computer";
  return (
    <WaysPage
      title="Where do you keep your fonts?"
      body="Fontface reads them where they are. Nothing is copied or moved, and you can turn any font on for every app."
      foot={
        installed > 0 && (
          <div className="-mt-1.5 flex items-center gap-2 px-0.5">
            <p className="type-ui flex-1 text-text-label">
              Your {computer}'s {installed.toLocaleString()} font {installed === 1 ? "family is" : "families are"} already here.
            </p>
            <Button size="sm" variant="ghost" onClick={onSkip}>
              Show Them
            </Button>
          </div>
        )
      }
    >
      <Way icon="folder" title="A folder of fonts" body={`On this ${computer}, an external drive, or a cloud drive.`}>
        <Button size="sm" onClick={onAddFolder}>
          Add Folder…
        </Button>
      </Way>
      <Way icon="shopping-bag" title="Fonts you buy" body="Watch Downloads, and add each purchase when it arrives.">
        <Button size="sm" variant="outline" aria-label="Set up fonts you buy" onClick={onPurchases}>
          Set Up…
        </Button>
      </Way>
      <Way icon="earth" title="Google Fonts" body="Browse free families, and get the ones you like.">
        <Button size="sm" variant="outline" aria-label="Browse Google Fonts" onClick={onGoogle}>
          Browse
        </Button>
      </Way>
    </WaysPage>
  );
}
