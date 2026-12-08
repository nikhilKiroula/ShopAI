// Page numbers with "..." gaps, e.g. 1 ... 4 [5] 6 ... 20
const getPageItems = (page, totalPages) => {
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);

  const sorted = [...pages]
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);

  const items = [];

  sorted.forEach((p, index) => {
    if (index > 0 && p - sorted[index - 1] > 1) {
      items.push(`gap-${p}`);
    }

    items.push(p);
  });

  return items;
};

const buttonClass =
  "min-w-10 rounded-lg border px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40";

const Pagination = ({ page, totalPages, onPageChange }) => {
  if (!totalPages || totalPages <= 1) {
    return null;
  }

  return (
    <nav
      aria-label="Pagination"
      className="mt-8 flex flex-wrap items-center justify-center gap-2"
    >
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className={`${buttonClass} border-gray-300 bg-white text-gray-700 hover:bg-gray-100`}
      >
        Previous
      </button>

      {getPageItems(page, totalPages).map((item) =>
        typeof item === "string" ? (
          <span key={item} className="px-1 text-gray-400">
            …
          </span>
        ) : (
          <button
            key={item}
            type="button"
            aria-current={item === page ? "page" : undefined}
            onClick={() => onPageChange(item)}
            className={`${buttonClass} ${
              item === page
                ? "border-[#0B57D0] bg-[#0B57D0] text-white"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            {item}
          </button>
        ),
      )}

      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className={`${buttonClass} border-gray-300 bg-white text-gray-700 hover:bg-gray-100`}
      >
        Next
      </button>
    </nav>
  );
};

export default Pagination;
