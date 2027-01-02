import { Outlet } from "@tanstack/react-router";

function OutletComponent() {
  return (
    <div
      className="text-text bg-background relative h-screen w-screen overflow-hidden"
      aria-label="iluhaAnime"
    >
      <Outlet />
    </div>
  );
}

export default OutletComponent;
