import { AthletePeriod } from "@/widgets/athlete-period";
import { BuilderDay } from "@/widgets/builder-day";
import { CalendarBar } from "@/widgets/calendar-bar";

function TrainerPage() {
  return (
    <div>
      <AthletePeriod />
      <CalendarBar />
      <BuilderDay />
    </div>
  );
}

export default TrainerPage;
