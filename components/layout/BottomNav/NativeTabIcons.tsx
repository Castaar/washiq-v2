// Tab bar icons in the style of iOS (SF Symbols look): a thin outline when the tab is
// idle, a filled shape when it is active. Only used in the store app (BottomNav native).

type IconName = 'home' | 'doc' | 'warning' | 'more' | 'list' | 'clock' | 'box' | 'person' | 'calendar';

const SIZE = 26;

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {children}
    </svg>
  );
}

const line = { stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export function NativeTabIcon({ name, active }: { name: IconName; active: boolean }) {
  switch (name) {
    case 'home':
      return active ? (
        <Svg>
          <path fill="currentColor" d="M11.3 2.6a1.1 1.1 0 0 1 1.4 0l8.6 7.1c.5.4.2 1.2-.4 1.2H19.5V20a1.5 1.5 0 0 1-1.5 1.5h-3.3v-5.2a1 1 0 0 0-1-1h-3.4a1 1 0 0 0-1 1v5.2H6A1.5 1.5 0 0 1 4.5 20v-9.1H3.1c-.6 0-.9-.8-.4-1.2z" />
        </Svg>
      ) : (
        <Svg>
          <path {...line} d="M3.5 10.5 12 3.5l8.5 7M5.5 9v11a1 1 0 0 0 1 1h3.7v-5.5h3.6V21h3.7a1 1 0 0 0 1-1V9" />
        </Svg>
      );
    case 'doc':
      return active ? (
        <Svg>
          <defs>
            <mask id="nti-doc">
              <rect width="24" height="24" fill="#fff" />
              <path d="M8.5 12.5h7M8.5 16h7M8.5 9h3" stroke="#000" strokeWidth="1.6" strokeLinecap="round" />
            </mask>
          </defs>
          <path fill="currentColor" mask="url(#nti-doc)" d="M7 2.5h6.6c.4 0 .8.2 1.1.4l4.4 4.4c.3.3.4.7.4 1.1V19a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 19V5A2.5 2.5 0 0 1 7 2.5" />
        </Svg>
      ) : (
        <Svg>
          <path {...line} d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5zM13.5 3v4.5a1 1 0 0 0 1 1H19M8.5 12.5h7M8.5 16h7" />
        </Svg>
      );
    case 'warning':
      return active ? (
        <Svg>
          <defs>
            <mask id="nti-warn">
              <rect width="24" height="24" fill="#fff" />
              <path d="M12 9v4.5" stroke="#000" strokeWidth="2" strokeLinecap="round" />
              <circle cx="12" cy="17" r="1.2" fill="#000" />
            </mask>
          </defs>
          <path fill="currentColor" mask="url(#nti-warn)" d="M10.3 3.6a2 2 0 0 1 3.4 0l8 13.9a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3z" />
        </Svg>
      ) : (
        <Svg>
          <path {...line} d="M10.7 4.2a1.5 1.5 0 0 1 2.6 0l7.9 13.7A1.5 1.5 0 0 1 19.9 20H4.1a1.5 1.5 0 0 1-1.3-2.1zM12 9.5v4" />
          <circle cx="12" cy="16.8" r="1" fill="currentColor" />
        </Svg>
      );
    case 'more':
      return active ? (
        <Svg>
          <defs>
            <mask id="nti-more">
              <rect width="24" height="24" fill="#fff" />
              <circle cx="7.5" cy="12" r="1.4" fill="#000" />
              <circle cx="12" cy="12" r="1.4" fill="#000" />
              <circle cx="16.5" cy="12" r="1.4" fill="#000" />
            </mask>
          </defs>
          <circle cx="12" cy="12" r="9.5" fill="currentColor" mask="url(#nti-more)" />
        </Svg>
      ) : (
        <Svg>
          <circle cx="12" cy="12" r="9" {...line} />
          <circle cx="7.5" cy="12" r="1.2" fill="currentColor" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" />
          <circle cx="16.5" cy="12" r="1.2" fill="currentColor" />
        </Svg>
      );
    case 'list':
      return (
        <Svg>
          <path {...line} strokeWidth={active ? 2.2 : 1.6} d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10" />
          <circle cx="5" cy="6.5" r="1.4" fill="currentColor" />
          <circle cx="5" cy="12" r="1.4" fill="currentColor" />
          <circle cx="5" cy="17.5" r="1.4" fill="currentColor" />
        </Svg>
      );
    case 'clock':
      return active ? (
        <Svg>
          <defs>
            <mask id="nti-clock">
              <rect width="24" height="24" fill="#fff" />
              <path d="M12 7v5.2l3.3 2" stroke="#000" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </mask>
          </defs>
          <circle cx="12" cy="12" r="9.5" fill="currentColor" mask="url(#nti-clock)" />
        </Svg>
      ) : (
        <Svg>
          <circle cx="12" cy="12" r="9" {...line} />
          <path {...line} d="M12 7v5.2l3.3 2" />
        </Svg>
      );
    case 'box':
      return active ? (
        <Svg>
          <path fill="currentColor" d="M11.2 2.7a1.8 1.8 0 0 1 1.6 0l7.4 3.7c.2.1.2.4 0 .5L12 11 3.8 6.9c-.2-.1-.2-.4 0-.5zM3 8.6l8.3 4.1v8.8L4 17.9a1.8 1.8 0 0 1-1-1.6zm18 0v7.7c0 .7-.4 1.3-1 1.6l-7.3 3.6v-8.8z" />
        </Svg>
      ) : (
        <Svg>
          <path {...line} d="M12 3 20.5 7.3v9.4L12 21l-8.5-4.3V7.3zM3.5 7.3 12 11.6l8.5-4.3M12 11.6V21" />
        </Svg>
      );
    case 'calendar':
      return active ? (
        <Svg>
          <path fill="currentColor" d="M8 2.2c.5 0 .9.4.9.9v1h6.2v-1a.9.9 0 1 1 1.8 0v1h.6A2.5 2.5 0 0 1 20 6.6v1.6H4V6.600A2.5 2.5 0 0 1 6.500 4.100h.6v-1c0-.5.4-.9.9-.9M4 9.800h16v9.200a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 19z" />
        </Svg>
      ) : (
        <Svg>
          <path {...line} d="M6.500 5h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M4.500 9.500h15M8 3v3.500M16 3v3.500" />
        </Svg>
      );
    case 'person':
      return active ? (
        <Svg>
          <circle cx="12" cy="8" r="4.2" fill="currentColor" />
          <path fill="currentColor" d="M4 19.5c0-3.3 3.6-5.5 8-5.5s8 2.2 8 5.5c0 .8-.6 1.5-1.4 1.5H5.4c-.8 0-1.4-.7-1.4-1.5" />
        </Svg>
      ) : (
        <Svg>
          <circle cx="12" cy="8" r="3.8" {...line} />
          <path {...line} d="M4.5 20c0-3.2 3.4-5.3 7.5-5.3s7.5 2.1 7.5 5.3" />
        </Svg>
      );
  }
}

export type { IconName as NativeTabIconName };
