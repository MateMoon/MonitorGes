// @vitest-environment jsdom
import {createElement} from 'react';import {afterEach,expect,it,vi} from 'vitest';import {render,screen,cleanup,fireEvent,waitFor} from '@testing-library/react';
import UserEditor from '../../src/components/UserEditor';
import {hasGlobalAccess,canUploadNominations,canReviewDataQuality} from '../../src/permissions';
import Panel from '../../src/pages/SupervisionResponsibilities';
import {getSupervisionActivity} from '../../src/services/supervision';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('separa acceso clínico global de importar y supervisar para los cuatro roles',()=>{
 for(const rol of ['ADMIN','COORDINADOR_SOME','PROFESIONAL','LECTOR'] as const){expect(hasGlobalAccess(rol)).toBe(['ADMIN','PROFESIONAL'].includes(rol));expect(canUploadNominations({rol,puedeCargarNominas:false})).toBe(rol!=='LECTOR');expect(canReviewDataQuality(rol)).toBe(['ADMIN','COORDINADOR_SOME'].includes(rol));}
});
it('coordinador conserva la pestaña de responsabilidades sin controles de autoasignación',async()=>{
 const data={funcionarios:[{id:'coord-ficticio',nombre:'Coordinador ficticio',rol:'COORDINADOR_SOME',activo:true,revision:'0'.repeat(64),reglasAsignacion:[]}],opciones:{problemasSalud:[],establecimientos:[],tiposGarantia:[]}};
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>({data})}));render(createElement(Panel,{nav:vi.fn(),onSessionExpired:vi.fn(),canEdit:false}));
 await screen.findByText('Coordinador ficticio');expect(screen.queryByRole('button',{name:/Editar reglas/})).toBeNull();expect(screen.getByText(/Solo ADMIN puede modificar responsabilidades/)).toBeTruthy();
});
it('admite el historial scoped sin tratarlo como respuesta incompleta',async()=>{
 const data={alcance:'RESPONSABILIDADES',zonaHoraria:'America/Santiago',generadoAt:'2026-12-02T12:00:00Z',limite:30,eventos:[]};
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>({data})}));expect(await getSupervisionActivity()).toEqual(data);
});
it('editar al coordinador conserva recepción deshabilitada y muestra su valor guardado',async()=>{
 HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
 const user:any={id:'coordinador-ficticio',username:'coord.ficticio',nombre:'Coordinador ficticio',nombres:'Coordinador',apellido:'Ficticio',email:'coordinador@example.invalid',rol:'COORDINADOR_SOME',activo:true,puedeCargarNominas:true,recibirInformeAutomatico:false,reglasAsignacion:[],tiposGarantia:[]};
 const saved=vi.fn(),fetcher=vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>({data:user})});vi.stubGlobal('fetch',fetcher);
 render(createElement(UserEditor,{user,options:{problemasSalud:[],establecimientos:[],tiposGarantia:[]},onClose:vi.fn(),onSaved:saved}));
 const checkbox=screen.getByLabelText('Recibir informe automático por correo') as HTMLInputElement;expect(checkbox.checked).toBe(false);expect(checkbox.disabled).toBe(false);
 fireEvent.change(screen.getByLabelText('Nombre'),{target:{value:'Coordinador actualizado'}});fireEvent.click(screen.getByRole('button',{name:'Guardar cambios'}));await waitFor(()=>expect(saved).toHaveBeenCalled());
 expect(JSON.parse(fetcher.mock.calls[0][1].body).recibirInformeAutomatico).toBe(false);
});
