import { useCallback, useEffect, useRef } from "react";
/** Request one batch per downward scroll, never just because rows render in view. */
export function useLoadMore({ hasNextPage, isFetchingNextPage, fetchNextPage }) {
    const rowRef = useRef(null);
    const requestingRef = useRef(false);
    const triggerRef = useCallback((node) => {
        rowRef.current = node;
    }, []);
    useEffect(() => {
        let previousY = window.scrollY;
        const requestIfNear = () => {
            const row = rowRef.current;
            if (!row || !hasNextPage || isFetchingNextPage || requestingRef.current)
                return;
            const bounds = row.getBoundingClientRect();
            if (bounds.height === 0 || bounds.top > window.innerHeight + 120 || bounds.bottom < 0)
                return;
            requestingRef.current = true;
            // Query owns the error and the footer provides an explicit retry.
            fetchNextPage().catch(() => undefined).finally(() => { requestingRef.current = false; });
        };
        const onScroll = () => {
            const y = window.scrollY;
            const downward = y > previousY;
            previousY = y;
            if (downward)
                requestIfNear();
        };
        const onWheel = (event) => {
            // On tall screens the first ten rows may fit without a scrollbar.
            if (!event.ctrlKey && event.deltaY > 0 && document.documentElement.scrollHeight <= window.innerHeight)
                requestIfNear();
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("wheel", onWheel, { passive: true });
        return () => {
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("wheel", onWheel);
        };
    }, [fetchNextPage, hasNextPage, isFetchingNextPage]);
    return triggerRef;
}
