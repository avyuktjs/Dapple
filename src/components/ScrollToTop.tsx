import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/** Reset window scroll to the top on every pathname change. */
export function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname]);
  return null;
}
