import { useCallback, useEffect, useRef, useState } from "react";
import { showError } from "./sonora";

/**
 * Loads when the view opens, and again on `reload`. `load` must be defined outside the component. `error` is only given
 * without any data to show: otherwise that stays, with a message.
 */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [isLoading, setIsLoading] = useState(true);
  const [turn, setTurn] = useState(0);
  const hasData = useRef(false);
  const reload = useCallback(() => {
    setError(undefined);
    setIsLoading(true);
    setTurn((before) => before + 1);
  }, []);
  useEffect(() => {
    load()
      .then(
        (data) => {
          hasData.current = true;
          setData(data);
        },
        (error) => (hasData.current ? showError(error) : setError(error)),
      )
      .finally(() => setIsLoading(false));
  }, [load, turn]);
  return { data, error, isLoading, reload };
}
