import React from "react";
import { initials } from "../../lib/crm/names";

export const Avatar: React.FC<{ name: string; size?: number }> = ({ name, size = 32 }) => <span className="avatar" style={{ width: size, height: size, fontSize: Math.max(11.5, size * 0.38) }} aria-hidden>{initials(name)}</span>;
