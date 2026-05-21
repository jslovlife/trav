import { Link, useLocation } from "@remix-run/react";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname.startsWith(href);
}

const IconMap = () => (
  <svg className="navItemIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
    <line x1="9" y1="3" x2="9" y2="18" />
    <line x1="15" y1="6" x2="15" y2="21" />
  </svg>
);

const IconCalendar = () => (
  <svg className="navItemIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="3" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const IconLocation = () => (
  <svg className="navItemIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="10" r="3" />
    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
  </svg>
);

export function Nav() {
  const loc = useLocation();
  return (
    <div className="nav">
      <div className="navInner">
        <NavItem href="/" active={isActive(loc.pathname, "/")} icon={<IconMap />}>
          地图
        </NavItem>
        <NavItem href="/trips" active={isActive(loc.pathname, "/trips")} icon={<IconCalendar />}>
          行程
        </NavItem>
        <NavItem href="/locations" active={isActive(loc.pathname, "/locations")} icon={<IconLocation />}>
          位置
        </NavItem>
      </div>
    </div>
  );
}

function NavItem({
  href,
  active,
  icon,
  children
}: {
  href: string;
  active: boolean;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Link to={href} className={`navItem ${active ? "navItemActive" : ""}`}>
      {icon}
      {children}
    </Link>
  );
}
