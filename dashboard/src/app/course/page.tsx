import { Redirect } from "@/components/redirect";

// Navigator was called Course for a short while. A saved link keeps working:
// the ticket in the address (?item=) comes along.
export default function CourseRedirect() {
  return <Redirect to="/navigator/" />;
}
