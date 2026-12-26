import pageUrl from "@/assets/landing/cited-law.webp";
import { citedPage } from "@/components/landing/citedPage";
import { LANDING_SAMPLES } from "@/content/landingSamples";
import { splitAnswer } from "@/lib/reader";

const { question, answer, source } = LANDING_SAMPLES[0];
const { place, size: [width, height] } = citedPage("law");
const [left, top, right, bottom] = [place[0] - 0.006, place[1], place[2] + 0.006, place[3]]; // the marker starts just before the letters
/** What is shown of the page: the cited passage and a little around it, as fractions of the page. */
const crop = { left: left - 0.014, top: top - 0.03, width: right - left + 0.028, height: bottom - top + 0.06 };
const percent = (value: number) => `${value * 100}%`;

/** One real answer of Docite and the passage it came from. Hidden on narrow screens, where the picture is not loaded either. */
export default function SignInSource() {
  return (
    <div className="docite-auth__source">
      <p className="docite-auth__question">{question}</p>
      <p>{splitAnswer(answer).map((part, at) => typeof part === "string" ? part : <span key={at} className="docite-citation-number">{part}</span>)}</p>
      <figure aria-labelledby="sign-in-source">
        <div className="docite-auth__page" style={{ aspectRatio: (crop.width * width) / (crop.height * height) }}>
          <img
            src={pageUrl}
            alt=""
            width={width}
            height={height} // without a size Safari never loads a lazy picture
            loading="lazy"
            style={{ width: percent(1 / crop.width), left: percent(-crop.left / crop.width), top: percent(-crop.top / crop.height) }}
          />
          <mark style={{ left: percent((left - crop.left) / crop.width), top: percent((top - crop.top) / crop.height), width: percent((right - left) / crop.width), height: percent((bottom - top) / crop.height) }} />
        </div>
        <figcaption id="sign-in-source">{source?.filename}, trang {source?.page}</figcaption>
      </figure>
      <small>Câu trả lời thật của Docite trên tài liệu công khai.</small>
    </div>
  );
}
