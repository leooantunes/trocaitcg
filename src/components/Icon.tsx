import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'swap'
  | 'list'
  | 'chat'
  | 'user'
  | 'pin'
  | 'bell'
  | 'back'
  | 'plus'
  | 'search'
  | 'send'
  | 'check'
  | 'store'
  | 'trash'
  | 'logout'
  | 'edit'
  | 'calendar'
  | 'share'
  | 'camera'
  | 'thumbUp'
  | 'thumbDown'
  | 'more';

export function Icon({ name, size = 22, color = '#F2F1EC', strokeWidth = 2 }: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const p = { fill: 'none', stroke: color, strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'swap' && <Path {...p} d="M7 7h11l-3-3M17 17H6l3 3" />}
      {name === 'list' && (
        <>
          <Rect {...p} x={4} y={3} width={16} height={18} rx={2} />
          <Path {...p} d="M8 8h8M8 12h8M8 16h5" />
        </>
      )}
      {name === 'chat' && <Path {...p} d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />}
      {name === 'user' && (
        <>
          <Circle {...p} cx={12} cy={8} r={4} />
          <Path {...p} d="M4 21a8 8 0 0 1 16 0" />
        </>
      )}
      {name === 'pin' && (
        <>
          <Path {...p} d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
          <Circle {...p} cx={12} cy={10} r={2.5} />
        </>
      )}
      {name === 'bell' && <Path {...p} d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />}
      {name === 'back' && <Path {...p} d="M15 5l-7 7 7 7" />}
      {name === 'plus' && <Path {...p} d="M12 5v14M5 12h14" />}
      {name === 'search' && (
        <>
          <Circle {...p} cx={11} cy={11} r={7} />
          <Path {...p} d="M20 20l-3.5-3.5" />
        </>
      )}
      {name === 'send' && <Path {...p} d="M5 12h14M13 6l6 6-6 6" />}
      {name === 'check' && <Path {...p} d="M5 12.5l4.5 4.5L19 7.5" />}
      {name === 'store' && <Path {...p} d="M3 10l9-6 9 6v10H3zM9 20v-6h6v6" />}
      {name === 'trash' && <Path {...p} d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />}
      {name === 'logout' && <Path {...p} d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11" />}
      {name === 'edit' && <Path {...p} d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />}
      {name === 'calendar' && (
        <>
          <Rect {...p} x={3.5} y={5} width={17} height={15} rx={2} />
          <Path {...p} d="M3.5 10h17M8 3v4M16 3v4" />
        </>
      )}
      {name === 'share' && <Path {...p} d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />}
      {name === 'camera' && (
        <>
          <Path {...p} d="M4 8h3l2-3h6l2 3h3v11H4z" />
          <Circle {...p} cx={12} cy={13} r={3.5} />
        </>
      )}
      {name === 'thumbUp' && <Path {...p} d="M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2.5 2.5L13 9h6a2 2 0 0 1 2 2.3l-1.2 6.6A2.5 2.5 0 0 1 17.3 20H7" />}
      {name === 'thumbDown' && <Path {...p} d="M7 13V4H4v9zM7 13l4 8a2 2 0 0 0 2.5-2.5L13 15h6a2 2 0 0 0 2-2.3l-1.2-6.6A2.5 2.5 0 0 0 17.3 4H7" />}
      {name === 'more' && (
        <>
          <Circle cx={5} cy={12} r={1.8} fill={color} />
          <Circle cx={12} cy={12} r={1.8} fill={color} />
          <Circle cx={19} cy={12} r={1.8} fill={color} />
        </>
      )}
    </Svg>
  );
}
