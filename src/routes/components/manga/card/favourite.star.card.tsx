import { Star } from "lucide-react";

export function FavouriteStar({ className }: { className?: string }) {
  return <Star className={`${className ?? ""} text-fav-gold fill-current`} />;
}
