import { useEffect, useState } from "react";
import { showError } from "./sonora";

/** Loads once when the view opens. `load` must be defined outside the component. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => {
    load()
      .then(setData, showError)
      .finally(() => setIsLoading(false));
  }, [load]);
  return { data, isLoading };
}
