"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

// Which friction point the user is at — drives the assistant's starter chips.
// Screens SET it (in their open handlers); the widget READS it. Shared via
// context because the widget and the screens live in separate subtrees.
export type AssistantTopic = "default" | "funding" | "withdraw" | "metamask";

const AssistantCtx = createContext<{
  topic: AssistantTopic;
  setTopic: (t: AssistantTopic) => void;
}>({ topic: "default", setTopic: () => {} });

export function AssistantProvider({ children }: { children: ReactNode }) {
  const [topic, setTopic] = useState<AssistantTopic>("default");
  // Memoize so an unrelated parent rerender (e.g. wagmi state change) doesn't
  // recreate the value and rerender every consumer. setTopic is already stable.
  const value = useMemo(() => ({ topic, setTopic }), [topic]);
  return (
    <AssistantCtx.Provider value={value}>{children}</AssistantCtx.Provider>
  );
}

export function useAssistant() {
  return useContext(AssistantCtx);
}
