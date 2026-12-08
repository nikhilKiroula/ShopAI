import { useRouteError } from "react-router-dom";

// Shown when a page throws while rendering, instead of React Router's
// default "Unexpected Application Error" screen.
const RouteError = () => {
  const error = useRouteError();

  console.error("Page crashed:", error);

  return (
    <section className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-bold text-gray-900">
          Something went wrong
        </h1>

        <p className="mt-3 text-gray-600">
          We could not load this page. The server may be starting up or
          temporarily unavailable. Please try again in a moment.
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-[#0B57D0] px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Reload page
          </button>

          <a
            href="/"
            className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100"
          >
            Go to home
          </a>
        </div>
      </div>
    </section>
  );
};

export default RouteError;
