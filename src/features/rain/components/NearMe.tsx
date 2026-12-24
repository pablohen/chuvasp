import {
  Button,
  Group,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { CrosshairIcon, XIcon } from "@phosphor-icons/react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { FloodRow } from "~/features/floods/components/FloodRow";
import { Fold } from "~/features/floods/components/Fold";
import { floodPhase } from "~/features/floods/active";
import {
  COVERAGE,
  FLOODS_UNKNOWN_HERE,
  moreText,
  nearText,
  unplacedText,
} from "~/features/floods/text";
import { hasFloods } from "~/features/area/scope";
import { type CityShapes, loadCityShapes } from "~/features/area/shapes";
import type { NearMeResult, Position } from "../near-me";
import type { Station } from "../schemas";
import { type rainNote, shortName } from "../view";
import type { RainWindow } from "../windows";
import { StationList } from "./StationList";

/** How many of each show before the fold: the panel is small on phones. */
const SHOWN = 2;
const stationsText = (count: number) =>
  `Mais ${count} ${count === 1 ? "estação próxima" : "estações próximas"}`;
const KM = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const KM_ROUND = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
/** The borders are a nicety: a slow network must not hold the answer. */
const SHAPES_WAIT_MS = 10_000;

const windowText = (w: RainWindow) =>
  w === 1 ? "última 1 h" : `últimas ${w} h`;

/** Asks the browser for the position; it's used on this page only. */
export function NearMe({
  result,
  onPosition,
  onClose,
  cancel,
  above,
  buttonRef,
  window: w,
  rainNote: note,
  valueOf,
  selected,
  onSelect,
  nowMs,
  floodTexts: texts,
  selectedFlood,
  onSelectFlood,
}: {
  result: NearMeResult | null;
  /** The cities' borders are null when they didn't load. */
  onPosition: (position: Position, shapes: CityShapes | null) => void;
  /** Forgets the position. */
  onClose: () => void;
  /** A change drops the answer still awaited: another place was chosen. */
  cancel: number;
  /** What stays between the button and the results. */
  above?: ReactNode;
  /** The button, for whoever has to give the focus back. */
  buttonRef?: RefObject<HTMLButtonElement | null>;
  window: RainWindow;
  /** From `rainNote`: the rain here comes before the panel's own notices. */
  rainNote: ReturnType<typeof rainNote>;
  valueOf: (station: Station) => string;
  selected: string | undefined;
  onSelect: (id: string) => void;
  nowMs: number;
  /**
   * From `floodsProblem`, `floodsProblemSpoken` and `noFloodsText`; undefined
   * without floods.
   */
  floodTexts:
    | { problem: string | null; spoken: string | null; none: string | null }
    | undefined;
  selectedFlood: string | undefined;
  onSelectFlood: (id: string | undefined) => void;
}) {
  const [locating, setLocating] = useState(false);
  const ownRef = useRef<HTMLButtonElement>(null);
  const button = buttonRef ?? ownRef;
  /** The request whose answer still counts. */
  const request = useRef(0);
  useEffect(() => {
    request.current++;
    setLocating(false);
  }, [cancel]);
  const locate = () => {
    const id = ++request.current;
    if (!navigator.geolocation) return onPosition({ errorCode: 2 }, null);
    setLocating(true);
    const loading = Promise.race([
      loadCityShapes().catch(() => null),
      new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), SHAPES_WAIT_MS),
      ),
    ]);
    const done = async (position: Position) => {
      const shapes = "lat" in position ? await loading : null;
      // Closed meanwhile: a late answer must not open the results again.
      if (id !== request.current) return;
      setLocating(false);
      onPosition(position, shapes);
    };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => done({ lat: coords.latitude, lon: coords.longitude }),
      (err) => done({ errorCode: err.code as 1 | 2 | 3 }),
      { timeout: 10_000, maximumAge: 60_000 },
    );
  };
  const close = () => {
    request.current++;
    // A locating button is disabled, and can't take the focus.
    flushSync(() => {
      setLocating(false);
      onClose();
    });
    button.current?.focus();
  };
  const near = result?.kind === "ok" ? result : undefined;
  const closest = near?.stations[0];
  const farText =
    near?.far && closest
      ? `A estação mais próxima está a ${KM_ROUND.format(closest.km)} km. Onde você está, a chuva pode ser outra.`
      : null;
  // Where floods aren't known, nothing may look like there are none.
  const known = !near || hasFloods(near.scope);
  const floodTexts = known ? texts : undefined;
  const floods = (known && near?.floods) || [];
  const closestFlood = floods[0];
  const more = near && moreText(near.more);
  const closestKind =
    closestFlood && floodPhase(closestFlood.flood, nowMs) === "active"
      ? "ativo"
      : "sem horário de fim";
  const none = floods.length === 0 && floodTexts?.none;
  const floodNote = floodTexts?.problem ?? none;
  const spokenNote = floodTexts?.spoken ?? none;
  // Somewhere along a street: this is the least it can be.
  const floodDistance = ({ flood, km }: (typeof floods)[number]) =>
    `a ${KM.format(km)} km${flood.place.precision === "street" ? " ou mais" : ""}`;
  const moreFloods = floods.slice(SHOWN);
  const moreFloodsText = `Mais ${nearText(moreFloods.length)}`;
  const moreStations = near?.stations.slice(SHOWN) ?? [];
  const floodRows = (list: typeof floods, label: string) =>
    list.length > 0 && (
      <Stack component="ul" gap={0} m={0} p={0} aria-label={label}>
        {list.map((row) => (
          <li key={row.flood.id} style={{ listStyle: "none" }}>
            <FloodRow
              flood={row.flood}
              nowMs={nowMs}
              selected={row.flood.id === selectedFlood}
              onSelect={onSelectFlood}
              distance={floodDistance(row)}
            />
          </li>
        ))}
      </Stack>
    );
  const stationRows = (list: typeof moreStations, label: string) => (
    <StationList
      label={label}
      rows={list.map(({ station, km }) => ({
        station,
        value: valueOf(station),
        detail: `a ${KM.format(km)} km`,
      }))}
      selected={selected}
      onSelect={onSelect}
    />
  );
  return (
    <Stack gap={6}>
      <Group gap="xs" wrap="nowrap">
        <Button
          ref={button}
          flex={1}
          variant="light"
          size="xs"
          leftSection={<CrosshairIcon size={16} aria-hidden />}
          onClick={locate}
          loading={locating}
        >
          Perto de mim
        </Button>
        {result && (
          <Button
            variant="default"
            size="xs"
            leftSection={<XIcon size={14} aria-hidden />}
            onClick={close}
            aria-label="Fechar os resultados de Perto de mim"
          >
            Fechar
          </Button>
        )}
      </Group>
      <div aria-live="polite">
        {result?.kind === "message" && <Text size="sm">{result.text}</Text>}
        {/* Only the summary, without ages: a change is read aloud again. */}
        {closest && (
          <VisuallyHidden>
            Estação mais próxima:{" "}
            {shortName(closest.station.name, closest.station.city)}, a{" "}
            {KM.format(closest.km)} km.
            {farText && ` ${farText}`}
            {note && ` ${note.spoken}`}
            {closestFlood &&
              ` Alagamento mais próximo: ${closestFlood.flood.street}, ${floodDistance(closestFlood)}, ${closestKind}.`}
            {floodTexts && more && ` ${more}`}
            {floodTexts &&
              near &&
              near.unplaced > 0 &&
              ` ${unplacedText(near.unplaced)}.`}
            {spokenNote && ` ${spokenNote}`}
            {floodTexts && ` Alagamentos: ${COVERAGE}`}
            {texts && !known && ` ${FLOODS_UNKNOWN_HERE}`}
          </VisuallyHidden>
        )}
      </div>
      {above}
      {near && texts && !known && (
        <Text size="xs" fw={600}>
          {FLOODS_UNKNOWN_HERE}
        </Text>
      )}
      {near && floodTexts && (
        <Stack gap={4}>
          <Title order={2} size="h6">
            Alagamentos mais próximos
          </Title>
          <Text size="xs" c="dimmed">
            {COVERAGE}
          </Text>
          {floodNote && (
            <Text size="xs" fw={600}>
              {floodNote}
            </Text>
          )}
          {floodRows(floods.slice(0, SHOWN), "Alagamentos mais próximos")}
          {moreFloods.length > 0 && (
            <Fold
              summary={moreFloodsText}
              holds={
                moreFloods.find((f) => f.flood.id === selectedFlood)?.flood.id
              }
            >
              {floodRows(moreFloods, moreFloodsText)}
            </Fold>
          )}
          {more && <Text size="xs">{more}</Text>}
          {(floods.length > 0 || near.unplaced > 0) && (
            <Text size="xs" c="dimmed">
              Fora desta lista: os encerrados
              {near.unplaced ? ` e ${unplacedText(near.unplaced)}` : ""}.
            </Text>
          )}
        </Stack>
      )}
      {near && (
        <Stack gap={4}>
          <Title order={2} size="h6">
            Estações mais próximas · {windowText(w)}
          </Title>
          {farText && (
            <Text size="xs" fw={600}>
              {farText}
            </Text>
          )}
          {note && (
            <Text size="xs" fw={600}>
              {note.text}
            </Text>
          )}
          {stationRows(near.stations.slice(0, SHOWN), "Estações mais próximas")}
        </Stack>
      )}
      {moreStations.length > 0 && (
        <Fold
          summary={stationsText(moreStations.length)}
          holds={
            moreStations.find((s) => s.station.id === selected)?.station.id
          }
        >
          {stationRows(moreStations, stationsText(moreStations.length))}
        </Fold>
      )}
    </Stack>
  );
}
