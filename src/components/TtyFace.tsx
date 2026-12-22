import { useEffect, useState } from "react";
import animatedCat from "../../assets/tty-faces/animated/cat.svg?url";
import animatedConfused from "../../assets/tty-faces/animated/confused.svg?url";
import animatedError from "../../assets/tty-faces/animated/error.svg?url";
import animatedHappy from "../../assets/tty-faces/animated/happy.svg?url";
import animatedIdle from "../../assets/tty-faces/animated/idle.svg?url";
import animatedLove from "../../assets/tty-faces/animated/love.svg?url";
import animatedSleepy from "../../assets/tty-faces/animated/sleepy.svg?url";
import animatedWink from "../../assets/tty-faces/animated/wink.svg?url";
import animatedWow from "../../assets/tty-faces/animated/wow.svg?url";
import staticCat from "../../assets/tty-faces/static/cat.svg?url";
import staticConfused from "../../assets/tty-faces/static/confused.svg?url";
import staticError from "../../assets/tty-faces/static/error.svg?url";
import staticHappy from "../../assets/tty-faces/static/happy.svg?url";
import staticIdle from "../../assets/tty-faces/static/idle.svg?url";
import staticLove from "../../assets/tty-faces/static/love.svg?url";
import staticSleepy from "../../assets/tty-faces/static/sleepy.svg?url";
import staticWink from "../../assets/tty-faces/static/wink.svg?url";
import staticWow from "../../assets/tty-faces/static/wow.svg?url";

export type TtyFaceMood =
  | "idle"
  | "wink"
  | "happy"
  | "cat"
  | "love"
  | "wow"
  | "confused"
  | "sleepy"
  | "error";

export const TTY_FACE_MOODS: TtyFaceMood[] = [
  "love",
  "happy",
  "cat",
  "wink",
  "wow",
  "idle",
  "confused",
  "sleepy",
  "error",
];

export const TTY_FACE_LABELS: Record<TtyFaceMood, string> = {
  idle: "待机",
  wink: "眨眼",
  happy: "开心",
  cat: "猫猫",
  love: "心动",
  wow: "惊讶",
  confused: "困惑",
  sleepy: "犯困",
  error: "报错",
};

const ANIMATED_FACES: Record<TtyFaceMood, string> = {
  idle: animatedIdle,
  wink: animatedWink,
  happy: animatedHappy,
  cat: animatedCat,
  love: animatedLove,
  wow: animatedWow,
  confused: animatedConfused,
  sleepy: animatedSleepy,
  error: animatedError,
};

const STATIC_FACES: Record<TtyFaceMood, string> = {
  idle: staticIdle,
  wink: staticWink,
  happy: staticHappy,
  cat: staticCat,
  love: staticLove,
  wow: staticWow,
  confused: staticConfused,
  sleepy: staticSleepy,
  error: staticError,
};

interface TtyFaceProps {
  mood: TtyFaceMood;
  size?: number;
  className?: string;
  alt?: string;
}

/**
 * TTY Faces icon pack (assets/tty-faces): animated SVGs use embedded SMIL;
 * reduced-motion users get the matching static frame.
 */
export default function TtyFace({ mood, size = 24, className = "", alt }: TtyFaceProps) {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduceMotion(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  return (
    <img
      src={(reduceMotion ? STATIC_FACES : ANIMATED_FACES)[mood]}
      width={size}
      height={size}
      className={`tty-face tty-face-${mood} ${className}`}
      alt={alt ?? `TTY Faces ${TTY_FACE_LABELS[mood]}`}
      draggable={false}
      data-mood={mood}
    />
  );
}
