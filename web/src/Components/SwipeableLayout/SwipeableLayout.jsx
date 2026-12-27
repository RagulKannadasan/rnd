import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSwipeable } from 'react-swipeable';

// Define the order of the swipeable routes representing the main navigation tabs
const SWIPEABLE_ROUTES = [
  '/dashboard',
  '/community',
  '/user-events',
  '/plans',
  '/fitness'
];

const SwipeableLayout = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();

  const handlers = useSwipeable({
    onSwipedLeft: (eventData) => {
      if (eventData.event?.target?.closest?.('[data-no-swipe], input, textarea, select')) return;
      if (Math.abs(eventData.deltaX) < Math.abs(eventData.deltaY) * 1.5) return;
      const currentIndex = SWIPEABLE_ROUTES.indexOf(location.pathname);
      if (currentIndex !== -1 && currentIndex < SWIPEABLE_ROUTES.length - 1) {
        navigate(SWIPEABLE_ROUTES[currentIndex + 1]);
      }
    },
    onSwipedRight: (eventData) => {
      if (eventData.event?.target?.closest?.('[data-no-swipe], input, textarea, select')) return;
      if (Math.abs(eventData.deltaX) < Math.abs(eventData.deltaY) * 1.5) return;
      const currentIndex = SWIPEABLE_ROUTES.indexOf(location.pathname);
      if (currentIndex !== -1 && currentIndex > 0) {
        navigate(SWIPEABLE_ROUTES[currentIndex - 1]);
      }
    },
    trackTouch: true,
    trackMouse: false,
    delta: 65,
    swipeDuration: 500,
  });

  // Check if we are currently on one of the swipeable routes
  const isSwipeableRoute = SWIPEABLE_ROUTES.includes(location.pathname);

  if (!isSwipeableRoute) {
    return <>{children}</>;
  }

  return (
    <div {...handlers} style={{ width: '100%', height: '100%', minHeight: '100vh', overflowX: 'hidden' }}>
      {children}
    </div>
  );
};

export default SwipeableLayout;
