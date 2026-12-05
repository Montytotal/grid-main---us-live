(() => {
    "use strict";

    const hour = 60 * 60 * 1000;
    const timeZone = "America/Chicago";
    const wallTime = new Intl.DateTimeFormat("en-CA", {
        timeZone, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    });
    const displayTime = new Intl.DateTimeFormat("en-US", {
        timeZone, weekday: "short", month: "short", day: "numeric",
        hour: "numeric", minute: "2-digit", timeZoneName: "short"
    });
    const chartTime = new Intl.DateTimeFormat("en-US", {
        timeZone, weekday: "short", hour: "numeric", minute: "2-digit"
    });
    const displayPrice = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
    const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
    const months = Array.from({ length: 12 }, (_, month) => monthName.format(Date.UTC(2026, month, 1)).toLowerCase());
    const priceValue = /^([-+−]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:¢|cents?)?(?:\s*(?:\/\s*kWh|per\s+kWh))?$/i;
    const missingPrice = /^(?:n\/?a|unavailable|[-–—])?$/i;

    function localStamp(timestamp) {
        const parts = Object.fromEntries(wallTime.formatToParts(timestamp).map(({ type, value }) => [type, value]));
        return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
    }

    function parseCentralTime(rawTime, selectedDate) {
        const clockText = rawTime.replace(/\b([ap])\.m\.?/i, "$1m");
        const parts = clockText.match(/^(?:(\d{4}-\d{2}-\d{2})[T\s]+)?(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*(Z|[+-]\d{2}:\d{2})?$/i);
        if (!parts) throw new Error("Use a time such as 07:00 or 7 AM.");
        const [, explicitDate, rawHour, minutes, meridiem, offset] = parts;
        const clockMinutes = minutes || "00";
        let date = explicitDate || selectedDate;
        if (!date) throw new Error("Choose the table date or put the date on this line.");

        const midnight = Date.parse(`${date}T00:00:00Z`);
        if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) {
            throw new Error("Use a valid calendar date.");
        }
        if (Number(clockMinutes) > 59) throw new Error("Use a valid time.");
        let clockHour = Number(rawHour);
        if (meridiem) {
            if (clockHour < 1 || clockHour > 12 || offset) throw new Error("Use a 12-hour time from 1 AM to 12 PM or use a 24-hour time.");
            clockHour = clockHour % 12 + (meridiem.toUpperCase() === "PM" ? 12 : 0);
        }
        if (clockHour > 24 || (clockHour === 24 && clockMinutes !== "00")) throw new Error("Use a time from 00:00 to 24:00.");
        if (clockHour === 24) {
            date = new Date(midnight + 24 * hour).toISOString().slice(0, 10);
            clockHour = 0;
        }
        const clock = `${date}T${String(clockHour).padStart(2, "0")}:${clockMinutes}`;
        if (offset) {
            const timestamp = Date.parse(`${clock}:00${offset.toUpperCase()}`);
            if (!Number.isFinite(timestamp) || (offset.toUpperCase() !== "Z" && localStamp(timestamp) !== clock)) {
                throw new Error("The offset does not match Chicago time on that date.");
            }
            return timestamp;
        }

        const possibleHours = ["-05:00", "-06:00"]
            .map(zoneOffset => Date.parse(`${clock}:00${zoneOffset}`))
            .filter(timestamp => localStamp(timestamp) === clock);
        if (possibleHours.length === 0) throw new Error("This hour is skipped when Chicago switches to daylight saving time.");
        if (possibleHours.length === 2) throw new RangeError("This hour occurs twice. Include -05:00 or -06:00 to identify it.");
        return possibleHours[0];
    }

    function tableDate(row) {
        const parts = row.match(/hourly prices for\s+([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,\s*(\d{4})/i);
        if (!parts) return null;
        const [, month, day, year] = parts;
        const number = months.indexOf(month.toLowerCase()) + 1;
        if (!number) return null;
        return `${year}-${String(number).padStart(2, "0")}-${day.padStart(2, "0")}`;
    }

    function splitHourlyRow(row) {
        let cells = row.split(/\t|\s*[,|]\s*/).map(cell => cell.trim());
        if (cells.length > 1) return cells;
        cells = row.split(/ {2,}/);
        if (cells.length > 1) return cells;
        const pair = row.match(/^(.+?)\s+([-+−]?(?:\d+(?:\.\d+)?|\.\d+)\s*(?:¢|cents?)?(?:\s*(?:\/\s*kWh|per\s+kWh))?|n\/?a|[-–—])$/i);
        return pair ? pair.slice(1) : [row];
    }

    function readPrices(text, selectedDate, preferredKind) {
        const prices = new Map();
        const kinds = new Set();
        const detectedDates = new Set();
        let date = selectedDate;
        let sourceKind = null;
        let missing = 0;
        let repeated = 0;
        text.split(/\r?\n/).forEach((line, index) => {
            const row = line.trim();
            if (!row) return;
            const printedDate = tableDate(row);
            if (printedDate) {
                detectedDates.add(printedDate);
                date = printedDate;
                return;
            }
            if (/^(?:time\s*\(hour ending\)|price for the hour ending|hour ending|date\s+time)[,|\t ]+.*price/i.test(row)) {
                const dayAhead = /day[- ]ahead/i.test(row);
                const realTime = /real[- ]time|price for the hour ending/i.test(row);
                sourceKind = dayAhead && realTime ? "both" : realTime ? "real-time" : dayAhead ? "day-ahead" : null;
                return;
            }
            if (/^(?:all times are central time|the kwh prices above|day-ahead hourly prices become available)/i.test(row)) return;

            try {
                const cells = splitHourlyRow(line.trimStart());
                if (cells.length < 2 || cells.length > 3) {
                    throw new Error("Paste a row with an hour ending and prices in cents per kWh.");
                }
                const kind = cells.length === 3 || sourceKind === "both" ? preferredKind : sourceKind || preferredKind;
                const selectedPrice = cells[(cells.length === 3 || sourceKind === "both") && kind === "real-time" ? 2 : 1] ?? "";
                if (missingPrice.test(selectedPrice)) {
                    missing += 1;
                    return;
                }
                const value = selectedPrice.match(priceValue);
                if (!value) throw new Error("Enter a price in cents per kWh, such as 2.6¢ or -0.4.");
                const price = Number(value[1].replace("−", "-"));
                if (!Number.isFinite(price)) throw new Error("Enter a finite price in cents per kWh.");
                const ending = parseCentralTime(cells[0], date);
                if (ending % hour !== 0) throw new Error("Use a whole hour ending.");
                const start = ending - hour;
                if (prices.has(start)) throw new Error("This hour ending is already included.");
                kinds.add(kind);
                prices.set(start, price);
            } catch (error) {
                if (sourceKind && error instanceof RangeError) {
                    repeated += 1;
                    return;
                }
                throw new Error(`Line ${index + 1}. ${error.message}`);
            }
        });
        if (!prices.size) {
            if (missing || repeated) throw new Error("The selected price column has no available rates for these rows.");
            throw new Error("Paste at least one hourly price.");
        }
        if (kinds.size > 1) throw new Error("Compare day-ahead and real-time prices in separate imports.");
        return {
            points: [...prices].sort(([first], [second]) => first - second).map(([start, price]) => ({ start, price })),
            kind: [...kinds][0],
            missing,
            repeated,
            detectedDate: detectedDates.size === 1 ? [...detectedDates][0] : null
        };
    }

    function upcomingWindows(points, duration, now, readyBy = Infinity) {
        const candidates = [];
        for (let index = 0; index + duration <= points.length; index += 1) {
            const start = points[index].start;
            if (start < now) continue;
            const end = start + duration * hour;
            if (end > readyBy) break;
            const group = points.slice(index, index + duration);
            if (!group.every((point, offset) => point.start === start + offset * hour)) continue;
            candidates.push({
                start,
                end,
                average: group.reduce((sum, point) => sum + point.price, 0) / duration
            });
        }
        return candidates.sort((first, second) => first.average - second.average || first.start - second.start);
    }

    function makeElement(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }

    function rateText(rate) {
        return `${displayPrice.format(rate)}¢/kWh`;
    }

    function calendarTimestamp(timestamp) {
        return new Date(timestamp).toISOString().replace(/[-:]|\.\d{3}/g, "");
    }

    const root = document.querySelector("[data-comed-tool]");
    if (!root) return;
    const form = root.querySelector("#comed-prices-form");
    const input = root.querySelector("#comed-prices-input");
    const selectedDate = root.querySelector("#comed-price-date");
    const priceKind = root.querySelector("#comed-price-kind");
    const inputStatus = root.querySelector("#comed-prices-status");
    const chart = root.querySelector("#comed-chart");
    const chartStatus = root.querySelector("#comed-chart-status");
    const duration = root.querySelector("#comed-window-hours");
    const readyBy = root.querySelector("#comed-ready-by");
    const schedule = root.querySelector("#comed-schedule");
    const scheduleStatus = root.querySelector("#comed-schedule-status");
    const calendar = root.querySelector("#comed-calendar");
    const calendarStatus = root.querySelector("#comed-calendar-status");
    const sample = root.querySelector("#comed-load-example");
    const clear = root.querySelector("#comed-clear");
    if (!form || !input || !inputStatus || !chart || !chartStatus || !duration || !schedule || !scheduleStatus || !calendar) return;

    let points = [];
    let sampleMode = false;
    let importedKind = null;
    let selected = null;
    let refreshAtBoundary;

    function renderChart() {
        chart.replaceChildren();
        if (!points.length) {
            chartStatus.textContent = "Hourly prices appear here after you plan a window.";
            return;
        }
        const prices = points.map(point => point.price);
        const top = Math.max(0, ...prices);
        const bottom = Math.min(0, ...prices);
        const range = top - bottom || 1;
        const frame = makeElement("div", "comed-price-frame");
        const scale = makeElement("div", "comed-price-scale");
        const plot = makeElement("div", "comed-price-plot");
        frame.setAttribute("aria-hidden", "true");
        scale.append(makeElement("span", "", `${displayPrice.format(top)}¢`));
        if (top > bottom) scale.append(makeElement("span", "", `${displayPrice.format(bottom)}¢`));
        frame.append(scale, plot);
        plot.setAttribute("aria-hidden", "true");
        plot.style.setProperty("--comed-zero", `${top / range * 100}%`);
        const gaps = new Set(points.filter((point, index) => index && point.start > points[index - 1].start + hour).map(point => point.start));

        points.forEach(point => {
            const column = makeElement("span", "comed-price-column");
            column.title = `${displayTime.format(point.start)} - ${rateText(point.price)}`;
            if (gaps.has(point.start)) column.classList.add("comed-price-column-gap");
            if (point.price < 0) column.classList.add("comed-price-column-negative");
            column.style.setProperty("--comed-bar-size", `${Math.abs(point.price) / range * 100}%`);
            column.append(makeElement("span", "comed-price-bar"));
            plot.append(column);
        });

        const axis = makeElement("div", "comed-price-axis");
        axis.setAttribute("aria-hidden", "true");
        axis.append(makeElement("span", "", chartTime.format(points[0].start)), makeElement("span", "", chartTime.format(points.at(-1).start)));

        const details = makeElement("details", "comed-price-details");
        details.append(makeElement("summary", "", "View hourly values"));
        const table = makeElement("table", "comed-price-table");
        const header = table.createTHead().insertRow();
        ["Interval starts (Central)", "Price"].forEach(label => {
            const cell = makeElement("th", "", label);
            cell.scope = "col";
            header.append(cell);
        });
        const body = table.createTBody();
        points.forEach(point => {
            const row = body.insertRow();
            row.insertCell().textContent = displayTime.format(point.start);
            row.insertCell().textContent = rateText(point.price);
        });
        details.append(table);
        chart.append(frame, axis, details);
        const source = sampleMode ? "Illustrative" : importedKind === "real-time" ? "Real-time" : "Day-ahead";
        chartStatus.textContent = `${source} prices · ${points.length} ${points.length === 1 ? "hour" : "hours"} · ${rateText(Math.min(...prices))} to ${rateText(Math.max(...prices))}`;
    }

    function renderSchedule(preserveSelection = false) {
        clearTimeout(refreshAtBoundary);
        schedule.replaceChildren();
        const previousStart = preserveSelection ? selected?.start : undefined;
        selected = null;
        calendar.disabled = true;
        if (calendarStatus) calendarStatus.textContent = "";
        let deadline = Infinity;
        if (readyBy?.value) {
            try {
                deadline = parseCentralTime(readyBy.value);
            } catch (error) {
                scheduleStatus.textContent = error instanceof RangeError
                    ? "This ready-by time occurs twice during the Chicago clock change. Choose a time outside the repeated hour."
                    : `Check the ready-by time. ${error.message}`;
                readyBy.setAttribute("aria-invalid", "true");
                return;
            }
        }
        readyBy?.removeAttribute("aria-invalid");
        if (!points.length) {
            scheduleStatus.textContent = "Paste day-ahead prices to find upcoming windows.";
            return;
        }
        if (importedKind === "real-time") {
            scheduleStatus.textContent = "Real-time prices show completed hours. Paste day-ahead prices to plan an upcoming run.";
            return;
        }
        const hours = Number(duration.value);
        const now = Date.now();
        const windows = upcomingWindows(points, hours, now, deadline).slice(0, 3);
        if (!windows.length) {
            scheduleStatus.textContent = Number.isFinite(deadline)
                ? `No complete upcoming ${hours}-hour window ends by ${displayTime.format(deadline)}.`
                : points.at(-1).start < now
                    ? "Those prices are for past or already-started hours. Choose the table date and paste day-ahead prices."
                    : `No upcoming ${hours}-hour window has a price for every hour. Try a shorter run time or add the missing rates.`;
            return;
        }
        scheduleStatus.textContent = sampleMode
            ? "Example only. Paste actual prices to set a calendar reminder."
            : "Day-ahead estimates. Times are Central.";
        const choices = makeElement("div", "comed-window-options");
        choices.setAttribute("role", "group");
        choices.setAttribute("aria-label", "Upcoming price windows");
        selected = windows.find(window => window.start === previousStart) ?? windows[0];
        windows.forEach((window, index) => {
            const label = makeElement("label", "comed-window");
            const radio = document.createElement("input");
            radio.type = "radio";
            radio.name = "comed-selected-window";
            radio.checked = window === selected;
            const detail = makeElement("span", "comed-window-detail");
            const start = localStamp(window.start);
            const end = localStamp(window.end);
            const sameDay = start.slice(0, 10) === end.slice(0, 10);
            const sameOffset = Date.parse(`${end}Z`) - Date.parse(`${start}Z`) === window.end - window.start;
            detail.append(
                makeElement("strong", "comed-window-time", sameDay && sameOffset && displayTime.formatRange
                    ? displayTime.formatRange(window.start, window.end)
                    : `${displayTime.format(window.start)} – ${displayTime.format(window.end)}`),
                makeElement("span", "comed-window-rate", `${rateText(window.average)} average`)
            );
            if (index === 0) detail.append(makeElement("span", "comed-window-rank", "Lowest price"));
            radio.addEventListener("change", () => {
                selected = window;
                if (calendarStatus) calendarStatus.textContent = "";
            });
            label.append(radio, detail);
            choices.append(label);
        });
        schedule.append(choices);
        calendar.disabled = sampleMode;
        const nextStart = Math.min(...windows.map(window => window.start));
        refreshAtBoundary = setTimeout(() => renderSchedule(true), Math.min(hour, nextStart - now + 50));
    }

    function plan() {
        sampleMode = false;
        try {
            const result = readPrices(input.value, selectedDate?.value, priceKind?.value || "day-ahead");
            points = result.points;
            importedKind = result.kind;
            if (result.detectedDate && selectedDate) selectedDate.value = result.detectedDate;
            const notes = [`Loaded ${points.length} ${points.length === 1 ? "hour" : "hours"} of ${importedKind} prices.`];
            if (result.missing) notes.push(`Skipped ${result.missing} with a missing price.`);
            if (result.repeated) notes.push(`Skipped ${result.repeated} with a repeated clock time and no offset.`);
            inputStatus.textContent = notes.join(" ");
            input.removeAttribute("aria-invalid");
        } catch (error) {
            points = [];
            inputStatus.textContent = error.message;
            input.setAttribute("aria-invalid", "true");
        }
        renderChart();
        renderSchedule();
    }

    function invalidatePlan() {
        const hadResults = points.length > 0;
        points = [];
        importedKind = null;
        sampleMode = false;
        input.removeAttribute("aria-invalid");
        inputStatus.textContent = hadResults ? "Select Compare prices to calculate a new window." : "";
        renderChart();
        renderSchedule();
    }

    function showResultsOnMobile() {
        if (!points.length || !matchMedia("(max-width: 740px)").matches) return;
        const heading = root.querySelector(importedKind === "real-time" ? "#comed-chart-heading" : "#comed-planner-heading");
        heading?.focus();
    }

    form.addEventListener("submit", event => {
        event.preventDefault();
        plan();
        showResultsOnMobile();
    });
    input.addEventListener("input", invalidatePlan);
    selectedDate?.addEventListener("change", invalidatePlan);
    priceKind?.addEventListener("change", () => {
        if (input.value.trim() && !sampleMode) plan();
    });
    duration.addEventListener("change", () => renderSchedule());
    readyBy?.addEventListener("change", () => renderSchedule());
    root.querySelectorAll("[data-comed-source-day]").forEach(link => {
        link.addEventListener("click", () => {
            if (!selectedDate || input.value.trim()) return;
            const today = localStamp(Date.now()).slice(0, 10);
            const offset = Number(link.dataset.comedSourceDay) * 24 * hour;
            selectedDate.value = new Date(Date.parse(`${today}T00:00:00Z`) + offset).toISOString().slice(0, 10);
        });
    });

    sample?.addEventListener("click", () => {
        const firstStart = (Math.floor(Date.now() / hour) + 1) * hour;
        points = [4.7, 3.2, 1.8, 0.6, -0.4, 0.1, 1.9, 3.7, 5.6, 6.1, 4.9, 3.3]
            .map((price, index) => ({ start: firstStart + index * hour, price }));
        sampleMode = true;
        importedKind = null;
        inputStatus.textContent = input.value.trim() ? "Showing an example. Your draft prices are still in the form." : "Showing an example.";
        renderChart();
        renderSchedule();
        showResultsOnMobile();
    });

    clear?.addEventListener("click", () => {
        input.value = "";
        inputStatus.textContent = "";
        input.removeAttribute("aria-invalid");
        points = [];
        sampleMode = false;
        importedKind = null;
        renderChart();
        renderSchedule();
        input.focus();
    });

    calendar.addEventListener("click", () => {
        const now = Date.now();
        if (!selected || sampleMode) return;
        if (selected.start < now) {
            renderSchedule();
            if (calendarStatus) calendarStatus.textContent = "The selected window started. Choose another upcoming window.";
            return;
        }
        const start = calendarTimestamp(selected.start);
        const end = calendarTimestamp(selected.end);
        const reminder = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//USPowerData//Hourly electricity planner//EN",
            "BEGIN:VEVENT",
            `UID:comed-${start}-${end}@uspowerdata.com`,
            `DTSTAMP:${calendarTimestamp(now)}`,
            `DTSTART:${start}`,
            `DTEND:${end}`,
            "SUMMARY:Planned electricity use window",
            "DESCRIPTION:Based on imported prices. Verify the latest ComEd price.",
            "BEGIN:VALARM",
            "TRIGGER:-PT5M",
            "ACTION:DISPLAY",
            "DESCRIPTION:Your planned electricity use window starts soon.",
            "END:VALARM",
            "END:VEVENT",
            "END:VCALENDAR",
            ""
        ].join("\r\n");
        const url = URL.createObjectURL(new Blob([reminder], { type: "text/calendar;charset=utf-8" }));
        const download = document.createElement("a");
        download.href = url;
        download.download = "electricity-use-window.ics";
        document.body.append(download);
        download.click();
        download.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (calendarStatus) calendarStatus.textContent = "Open the downloaded file in your calendar to add the reminder.";
    });
})();
