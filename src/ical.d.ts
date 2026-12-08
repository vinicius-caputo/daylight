declare module "ical.js" {
  class Time {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
    isDate: boolean;
    zone: Timezone;
    toJSDate(): Date;
    toString(): string;
    clone(): Time;
  }
  class Property {
    toICALString():string;
    getFirstValue(): unknown;
    getParameter(name: string): string | undefined;
  }
  class Component {
    updatePropertyWithValue(name:string,value:unknown):unknown;
    addSubcomponent(component: Component): void;
    removeSubcomponent(component: Component): boolean;
    toString(): string;
    constructor(data: unknown);
    name: string;
    getAllSubcomponents(name?: string): Component[];
    getAllProperties(name?: string): Property[];
    getFirstPropertyValue(name: string): unknown;
    hasProperty(name: string): boolean;
  }
  class Timezone {
    constructor(options: { tzid: string } | Component);
    tzid: string;
    utcOffset(time: Time): number;
  }
  class Event {
    constructor(
      component: Component,
      options?: { exceptions?: Component[]; strictExceptions?: boolean },
    );
    component: Component;
    uid: string;
    summary: string;
    startDate: Time;
    endDate: Time;
    isRecurring(): boolean;
    iterator(): { next(): Time | null };
    getOccurrenceDetails(time: Time): {
      item: Event;
      startDate: Time;
      endDate: Time;
    };
  }
  const ICAL: {
    parse(value: string): unknown;
    Component: typeof Component;
    Event: typeof Event;
    Timezone: typeof Timezone;
    TimezoneService: {
      reset(): void;
      has(id: string): boolean;
      register(zone: Timezone | Component, name?: string): void;
    };
  };
  export default ICAL;
}
