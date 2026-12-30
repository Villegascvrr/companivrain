type Props = { children: string; href?: string; onClick?: () => void; small?: boolean };
/** The button of the public pages. */
export function Go({ children, href, onClick, small }: Props) {
  const name = small ? "go small" : "go";
  return href ? <a className={name} href={href}>{children}</a> : <button className={name} type={onClick ? "button" : "submit"} onClick={onClick}>{children}</button>;
}
