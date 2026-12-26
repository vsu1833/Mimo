"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** The list on screen, which the search box at the top searches while it's open. */
export interface OpenList {
  /** What it's searched for now, from the address. */
  query: string;
  /** Shows the matches. */
  apply: (query: string) => void;
}

const ListSearchContext = createContext<{
  list: OpenList | null;
  setList: (list: OpenList | null) => void;
} | null>(null);

export function ListSearchProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<OpenList | null>(null);
  const value = useMemo(() => ({ list, setList }), [list]);
  return <ListSearchContext value={value}>{children}</ListSearchContext>;
}

function useListSearchContext() {
  const context = useContext(ListSearchContext);
  if (!context) throw new Error("List search must be used inside <ListSearchProvider>");
  return context;
}

export const useOpenList = () => useListSearchContext().list;

/** Lets the search box at the top search this page's list, for as long as it's shown. */
export function useListSearch(query: string, apply: (query: string) => void) {
  const { setList } = useListSearchContext();
  useEffect(() => {
    const list = { query, apply };
    setList(list);
    return () => setList(null);
  }, [query, apply, setList]);
}
