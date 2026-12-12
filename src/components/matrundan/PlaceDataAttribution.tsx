/** Public data-source attribution, independent of group or place identity. */
export function PlaceDataAttribution({ map = false }: { map?: boolean }) {
  return (
    <span>
      <a
        href="https://www.geoapify.com/"
        target="_blank"
        rel="noopener noreferrer"
        className="pointer-events-auto underline"
      >
        {map ? "Powered by Geoapify" : "Geoapify"}
      </a>
      {map ? (
        <>
          {" · © "}
          <a
            href="https://openmaptiles.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="pointer-events-auto underline"
          >
            OpenMapTiles
          </a>
        </>
      ) : null}
      {" · © "}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        className="pointer-events-auto underline"
      >
        OpenStreetMap-bidragsgivare
      </a>
    </span>
  );
}
