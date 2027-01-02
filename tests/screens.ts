// The screens the app is tried on, in points.

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

const touch = (width: number, height: number) => ({
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
  userAgent: IPHONE,
  viewport: { height, width },
});
const mouse = (width: number, height: number) => ({
  viewport: { height, width },
});

export const SCREENS = {
  desktop: mouse(1440, 900),
  /** An iPhone Pro Max. */
  large: touch(430, 932),
  laptop: mouse(1280, 720),
  /** An iPhone on its side. */
  lying: touch(852, 393),
  /** An iPhone with a notch, the app on its home screen: under the hour. */
  phone: touch(375, 768),
  /** An iPhone SE. */
  small: touch(375, 667),
  smallest: touch(320, 568),
  tablet: touch(820, 1180),
  tabletLying: touch(1180, 820),
  wide: mouse(1920, 1080),
} as const;

export type Screen = keyof typeof SCREENS;
