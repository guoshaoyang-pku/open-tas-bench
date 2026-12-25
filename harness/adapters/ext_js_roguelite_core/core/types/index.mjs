                                                                             

/** Lado de uma batalha. */
                                      

/** Condições de status em batalha (battle-scoped — ver ADR 0001). */
                                             

/** Estágios de stat acumulados em batalha (-6..+6 por stat; ausente = 0). */
                                                                  

/** Multiplicadores de stat fixos na batalha (ex.: traits de sinergia; ausente = ×1). */
                                                                       

/** Sinergia de equipe ativa (ADR 0002): N membros do mesmo atributo. */
                            
                       
                                                 
                
              
                                                                      
                        
                       
 

/** Índices imutáveis dos dados de conteúdo (snapshot), passados como contexto aos reducers. */
                           
                                        
                                   
                          
 

export function buildGameData(
  species           ,
  items        ,
  bosses        ,
)           {
  return {
    species: new Map(species.map((s) => [s.id, s])),
    items: new Map(items.map((i) => [i.id, i])),
    bosses,
  };
}

/** A concrete unit on the team or in battle (an instance of a species). */
                       
                                           
              
                    
                
                                                           
                    
                                    
                        
 

/** Snapshot de um combatente para o log de batalha (a UI renderiza isto). */
                                    
              
                    
               
                
             
                
 

                         
                                                                          
     
                     
                 
                          
                       
                     
                                                                                          
                         
                    
                              
     
                                                                                
                                                                                   
                                              
                                                                   
                        
                                                                             
                                                                   
                                        
                                                                                       
                                   
                                             
                                          
                                                    
                                                                           
     
                         
                 
                  
                            
                    
                    
     
                                                  

                               
               
                        
                 
                                                               
                                        
 

/** Tipos de nó do mapa procedural. */
                      
           
            
             
          
          
           
           
          
           

                          
             
                 
                
                                                                          
                
                                                
                 
 

                          
                   
                      
                     
 

/** Opção oferecida num nó de recrutamento. */
                                
                    
                
 

/** Oferta de troca: o jogador escolhe qual membro atual entregar. */
                             
                    
                
 

/** Encontro pendente/resolvido no nó atual. */
                       
                                                                  
                                                                 
                                                                                
                                                 
                                        
                                           
                                       
                     

/** Prompt de digievolução aguardando escolha do jogador. */
                                  
              
                                                                    
                    
 

                                                                                   

/** Modo de regras da run. Normal preserva o comportamento do MVP. */
                                            

                           
                
               
                   
               
                        
                           
               
                                             
                      
                  
                              
                                    
                                                                          
                                
                                         
                  
                                                                
                     
 


//# sourceURL=types/index.mjs