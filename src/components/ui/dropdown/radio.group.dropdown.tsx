import { Menu as MenuPrimitive } from "@base-ui/react/menu";

export function DropMenuRadioGrp({ ...props }: MenuPrimitive.RadioGroup.Props) {
  return <MenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />;
}
