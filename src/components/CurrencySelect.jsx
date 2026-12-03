import {useId,useRef,useState} from 'react';
import {ChevronDown} from 'lucide-react';
import {matchingCurrencies} from '../services/currencies.js';
import './CurrencySelect.css';

// A searchable list: typing filters, only a listed code can be chosen.
export default function CurrencySelect({value,onChange,label,blankLabel='Select currency',disabled=false,id}) {
  const list = useId();
  const [open,setOpen] = useState(false);
  const [query,setQuery] = useState('');
  const [active,setActive] = useState(0);
  const box = useRef(null);
  const options = [['',blankLabel],...matchingCurrencies(query,value)].filter(([code]) => code || !query);
  const close = () => {setOpen(false);setQuery('');setActive(0);};
  const choose = code => {close();if(code!==(value||''))onChange(code);};
  function key(event) {
    if (event.key==='Escape') {close();return;}
    if (event.key==='ArrowDown'||event.key==='ArrowUp') {
      event.preventDefault();
      if (!open) return setOpen(true);
      setActive(index=>(index+(event.key==='ArrowDown'?1:options.length-1))%Math.max(options.length,1));
    } else if (event.key==='Enter') {
      event.preventDefault();
      if (open&&options[active]) choose(options[active][0]); else setOpen(true);
    }
  }
  return <span className="currency-select" ref={box} onBlur={event=>{if(!box.current.contains(event.relatedTarget))close();}}>
    <input id={id} role="combobox" aria-label={label} aria-expanded={open} aria-controls={list} aria-autocomplete="list"
      aria-activedescendant={open&&options[active] ? list+'-'+active : undefined}
      autoComplete="off" disabled={disabled} placeholder={blankLabel} value={open ? query : value || ''}
      onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)} onKeyDown={key}
      onChange={event=>{setQuery(event.target.value);setActive(0);setOpen(true);}}/>
    <ChevronDown aria-hidden="true"/>
    {open && <ul id={list} role="listbox" aria-label={label+' options'}>
      {options.map(([code,name],index)=><li key={code||'blank'} id={list+'-'+index} role="option" aria-selected={index===active}
        tabIndex={-1} onMouseDown={event=>{event.preventDefault();choose(code);}} onClick={event=>event.preventDefault()}><strong>{code || '—'}</strong> {name}</li>)}
      {!options.length && <li role="presentation">No matching currency</li>}
    </ul>}
  </span>;
}
